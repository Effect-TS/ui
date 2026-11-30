/**
 * @title Terminal apps with OpenTUI
 *
 * Build Effect UI terminal applications with `@effect/ui-opentui`, using the
 * OpenTUI vocabulary, global key shortcuts, controlled inputs, imperative
 * commands, and FFI-free, interaction and frame-rendered tests.
 */
import { NodeRuntime } from "@effect/platform-node"
import { Head, UiSchema } from "@effect/ui"
import {
  OpenTui,
  OpenTuiCommand,
  OpenTuiHost,
  OpenTuiSubscription
} from "@effect/ui-opentui"
import {
  OpenTuiPlay,
  OpenTuiTest,
  TestOpenTuiEvents
} from "@effect/ui-opentui/testing"
import { Locator, TestHost } from "@effect/ui/testing"
import { Effect, Layer, Schema } from "effect"

// ---------------------------------------------------------------------------
// Vocabulary, controlled inputs, global shortcuts, and quitting
// ---------------------------------------------------------------------------

const TaskMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { value: Schema.String },
  SubmittedDraft: {},
  ChangedSelection: { index: Schema.Number },
  SwitchedFocus: {},
  RequestedCopy: {},
  CompletedCopy: {
    status: Schema.Literals(["written", "sent", "unsupported", "failed"])
  },
  RequestedQuit: {}
})

const TaskModel = Schema.Struct({
  draft: Schema.String,
  items: Schema.Array(Schema.String),
  selectedIndex: Schema.Number,
  focus: Schema.Literals(["input", "list"]),
  copied: Schema.Boolean
})

// `OpenTui.component` supplies the OpenTUI vocabulary automatically, putting
// OpenTUI tags on `h`. Layout containers like `h.box` and `h.scrollbox` reject
// raw strings at compile time and runtime so every piece of text explicitly
// lives inside `h.text(...)` or an inline modifier (`h.span`, `h.b`, `h.i`,
// `h.u`, `h.a`).
export const TaskBoard = OpenTui.component({
  name: "TaskBoard",
  model: TaskModel,
  message: TaskMessage
}).make({
  init: () => ({
    draft: "",
    items: ["Wire OpenTUI host", "Add terminal Snake example"],
    selectedIndex: 0,
    focus: "input" as const,
    copied: false
  }),
  update: {
    UpdatedDraft: ($, { value }) => $.evolve({ draft: value }),
    SubmittedDraft: ($) => {
      const next = $.model.draft.trim()
      if (next === "") return $.model
      return $.evolve({
        draft: "",
        items: (items) => [...items, next]
      })
    },
    ChangedSelection: ($, { index }) => $.evolve({ selectedIndex: index }),
    SwitchedFocus: ($) =>
      $.evolve({ focus: (f) => (f === "input" ? "list" : "input") }),
    // `writeClipboardText` never fails. `written` is confirmed by the host
    // clipboard, `sent` went to the terminal over OSC 52 unconfirmed.
    RequestedCopy: ($) =>
      $.run(
        OpenTuiCommand.writeClipboardText(
          $.model.items[$.model.selectedIndex] ?? "",
          ({ status }) => TaskMessage.CompletedCopy({ status })
        )
      ),
    CompletedCopy: ($, { status }) =>
      $.evolve({ copied: status === "written" || status === "sent" }),
    // `OpenTuiCommand.quit()` destroys the CliRenderer cleanly, which ends
    // `OpenTuiHost.run(...)` and closes the application Scope.
    RequestedQuit: ($) => $.run(OpenTuiCommand.quit())
  },
  // `OpenTuiSubscription.shortcuts` attaches synchronously via
  // `Subscription.direct` with `preventDefault: true`, so matched shortcuts
  // are cancelled before the focused renderable consumes the key. By default
  // shortcuts ignore keys while an editor is focused unless `whileTyping: true`.
  subscriptions: () => [
    OpenTuiSubscription.shortcuts([
      { key: "tab", message: TaskMessage.SwitchedFocus(), whileTyping: true },
      { key: "c", message: TaskMessage.RequestedCopy() },
      { key: "q", message: TaskMessage.RequestedQuit() }
    ])
  ],
  // `Head.title` updates the terminal window title via `renderer.setTerminalTitle`.
  head: ({ model }) => [Head.title(`Tasks (${model.items.length})`)],
  view: (h, model) =>
    h.box.style({
      border: true,
      flexDirection: "column",
      padding: 1,
      gap: 1,
      width: 50
    }).title("Tasks").children(
      // `.focused(bool)` is controlled and applied in `commit()` (blurs before
      // focuses) so the Model owns the terminal focus ring cleanly.
      h.input.style({ width: 44 }).placeholder("New task...").value(model.draft)
        .focused(model.focus === "input")
        .on("input", ({ value }) => TaskMessage.UpdatedDraft({ value }))
        .on("enter", TaskMessage.SubmittedDraft()),
      // Inline option arrays are compared structurally by `OpenTuiHost`, so
      // passing fresh arrays on re-render does not reset the select widget.
      h.select.style({ width: 44, height: 6 }).options(
        model.items.map((name) => ({ name, description: "" }))
      ).selectedIndex(model.selectedIndex).focused(model.focus === "list")
        .on("selectionChanged", ({ index }) =>
          TaskMessage.ChangedSelection({ index })),
      h.text.style({ fg: "#9ca3af" }).children(
        h.b("Tab"),
        ": focus  ",
        h.b("Enter"),
        ": add  ",
        h.b("c"),
        model.copied ? ": copied  " : ": copy  ",
        h.b("q"),
        ": quit"
      )
    )
})

// ---------------------------------------------------------------------------
// Running a terminal app
// ---------------------------------------------------------------------------

// `OpenTuiHost.run` owns the `CliRenderer` lifecycle and completes once the
// renderer is destroyed (Ctrl+C, exit signal, or `OpenTuiCommand.quit()`).
export const main = () =>
  OpenTuiHost.run(TaskBoard, {}).pipe(NodeRuntime.runMain)

// ---------------------------------------------------------------------------
// Testing without FFI (`TestHost` + `TestOpenTuiEvents`)
// ---------------------------------------------------------------------------

// Use `TestHost.layer()` with `TestOpenTuiEvents.layer` for fast unit tests
// that do not load OpenTUI's native library.
export const unitTest = Effect.gen(function*() {
  const root = yield* TestHost.mount(TaskBoard, {})
  yield* TestHost.settle

  // Tab switches focus even while typing (`whileTyping: true`).
  const prevented = yield* TestOpenTuiEvents.pressKey("tab", { editable: true })
  yield* TestHost.settle
  return { prevented, focus: root.model()?.focus }
}).pipe(
  Effect.provide(Layer.merge(TestHost.layer(), TestOpenTuiEvents.layer)),
  Effect.scoped
)

// ---------------------------------------------------------------------------
// Interaction tests (`OpenTuiPlay`)
// ---------------------------------------------------------------------------

// `OpenTuiPlay` drives the tree as a user does, with no native library and
// only `TestHost.layer()`. It keeps the focused element as the terminal does:
// `.focused(true)`, `OpenTuiCommand.focus` and a left click move it. A key
// goes to the global listeners first, then to the focused element, so a
// shortcut that swallows a key meant for an input fails the test.
// What a widget does with a key, such as Enter in an input, isn't simulated:
// send its event with `fire`, or pick an option with `select`.
export const playTest = Effect.gen(function*() {
  const play = yield* OpenTuiPlay.make(TaskBoard, {})
  yield* play.type("Ship it")
  yield* play.fire(Locator.tag("input"), "enter", { value: "Ship it" })
  // The Tab shortcut moves focus to the list.
  yield* play.pressKey("tab")
  yield* play.expect(Locator.tag("select")).toBeFocused()
  yield* play.select(Locator.tag("select"), 2)
  yield* play.expect(Locator.tag("select")).toHaveSelectedIndex(2)
}).pipe(Effect.provide(TestHost.layer()), Effect.scoped)

// ---------------------------------------------------------------------------
// Integration testing with rendered terminal frames (`OpenTuiTest`)
// ---------------------------------------------------------------------------

// Use `OpenTuiTest.mount` to mount onto `@opentui/core/testing` and assert on
// rendered character frames (run Node with `--experimental-ffi`, or run on Bun).
// Clipboard Commands use an in-memory clipboard, exposed as `app.clipboard`.
export const frameTest = Effect.gen(function*() {
  const app = yield* OpenTuiTest.mount(TaskBoard, {}, {
    width: 54,
    height: 14
  })
  yield* app.typeText("Ship it")
  yield* app.pressEnter
  yield* app.pressKey("\t")
  yield* app.pressKey("c")
  return { frame: app.captureFrame(), copied: app.clipboard.get("clipboard") }
}).pipe(Effect.scoped)
