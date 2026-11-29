// @vitest-environment happy-dom
import { type Component, Mount, UiSchema } from "@effect/ui"
import { BrowserHost, Html, HtmlSubscription } from "@effect/ui/html"
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing"
import { Case, Locator, TestHost } from "@effect/ui/testing"
import { assert, describe, it } from "@effect/vitest"
import { Cause, Clock, Effect, Exit, Schema, type Scope } from "effect"
import { Menu } from "./fixtures/headless.ts"
import { Panes } from "./fixtures/panes.ts"
import { Settings } from "./fixtures/settings.ts"
import { TodoItem } from "./fixtures/todos.ts"

const Checkout = Html.component({
  name: "Checkout",
  model: Schema.Struct({
    log: Schema.Array(Schema.String),
    zip: Schema.String
  }),
  message: Schema.String
}).make({
  init: () => ({ log: [], zip: "old" }),
  update: ($, message) => ({
    log: [...$.model.log, message],
    zip: message === "fill" ? "new" : $.model.zip
  }),
  view: (h, model) =>
    h.div(
      h.form.on("focus", "form focus").on("submit", ({ entries }) =>
        `submit:${
          entries.map(([name, value]) => `${name}=${value}`).join("&")
        }`)
        .children(
          h.input.attr("name", "zip").attr("aria-label", "Zip").value(model.zip)
            .on("input", () => undefined),
          h.input.attr("name", "note").attr("aria-label", "Note").on("input", (
            { value }
          ) => `note:${value}`),
          h.input.attr("type", "radio").attr("name", "size").attr("value", "s")
            .attr("aria-label", "S").attr(
              "checked",
              ""
            ),
          h.input.attr("type", "radio").attr("name", "size").attr("value", "m")
            .attr("aria-label", "M")
            .on("change", ({ value }) => `size:${value}`),
          h.button.on("click", "fill").children("Fill"),
          h.button.on("click", "stopped", { preventDefault: true }).children(
            "Stop"
          )
        ),
      h.output(model.log.join("|"))
    )
})

const log = Locator.tag("output")

const frame = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

const inBrowser = Effect.fnUntraced(function*(
  component: Component.Any,
  act: (app: HTMLElement) => void | Promise<void>
) {
  const app = yield* Effect.acquireRelease(
    Effect.sync(() => document.body.appendChild(document.createElement("div"))),
    (element) => Effect.sync(() => element.remove())
  )
  yield* BrowserHost.mountEffect(component as typeof Settings, {}, app)
  yield* Effect.promise(async () => act(app))
  yield* Effect.promise(frame)
  return app.querySelector("output")!.textContent
}, Effect.scoped)

const play = <A, E>(
  test: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>
) => test.pipe(Effect.scoped, Effect.provide(TestHost.layer()))

const Shortcuts = Html.component({
  name: "Shortcuts",
  model: Schema.String,
  message: Schema.String
}).make({
  init: () => "",
  update: (_, key) => key,
  view: (h, key) => h.output(key),
  subscriptions: () => [
    HtmlSubscription.onDocument("keydown", ({ key }) => key)
  ]
})

const Focus = Mount.make(
  "Focus",
  { args: {} },
  (element: HTMLElement) => Effect.succeed(element.tagName)
)

const CounterMessage = UiSchema.TaggedEnum({
  Clicked: {},
  Focused: { tag: Schema.String }
})

// A button with a Focus mount; a click counts and emits the new count.
const Counter = Html.component({
  name: "Counter",
  props: Schema.Struct({ label: Schema.String }),
  model: Schema.Struct({ count: Schema.Number, focused: Schema.String }),
  message: CounterMessage,
  events: Schema.Number
}).make({
  init: () => ({ count: 0, focused: "" }),
  update: ($, message) =>
    CounterMessage.match(message, {
      Clicked: () => {
        const count = $.model.count + 1
        return $.set({ ...$.model, count }).emit(count)
      },
      Focused: ({ tag }) => ({ ...$.model, focused: tag })
    }),
  view: (h, model) =>
    h.div(
      h.button
        .onMount(
          Focus({}).pipe(Mount.map((tag) => CounterMessage.Focused({ tag })))
        )
        .on("click", CounterMessage.Clicked())
        .children(`${h.props.label} ${model.count}`),
      h.p(`${h.props.label}:${model.focused}`)
    )
})

describe("HtmlPlay", () => {
  it.effect("click and type refuse inert targets even when found with hidden: true, and fire still delivers", () =>
    Effect.gen(function*() {
      const Guarded = Html.component({
        name: "Guarded",
        model: Schema.Array(Schema.String),
        message: Schema.String
      }).make({
        init: (): ReadonlyArray<string> => [],
        update: ($, message) => [...$.model, message],
        view: (h, entries) =>
          h.div(
            h.section.attr("inert", "").children(
              h.button.on("click", "delete").children("Delete"),
              h.input.attr("aria-label", "Name").on(
                "input",
                ({ value }) => `name:${value}`
              )
            ),
            h.output(entries.join("|"))
          )
      })
      const p = yield* HtmlPlay.make(Guarded, {})
      const deleteButton = HtmlLocator.role("button", {
        name: "Delete",
        hidden: true
      })
      for (
        const step of [
          p.click(deleteButton),
          p.type(
            HtmlLocator.role("textbox", { name: "Name", hidden: true }),
            "x"
          )
        ]
      ) {
        const exit = yield* Effect.exit(step)
        assert.match(
          Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "",
          /is inert/
        )
      }
      yield* p.fire(deleteButton, "click")
      yield* p.expect(log).toHaveText("delete")
    }).pipe(play))

  it.effect("type, keydown and a click's defaults send what BrowserHost sends", () =>
    Effect.gen(function*() {
      const browser = yield* inBrowser(Settings, (app) => {
        const zip = HtmlLocator.getByRole(app, "textbox", {
          name: "Zip code"
        }) as HTMLInputElement
        HtmlLocator.type(zip, "10001")
        zip.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            shiftKey: true,
            bubbles: true
          })
        )
        HtmlLocator.click(
          HtmlLocator.getByRole(app, "checkbox", { name: "Agree" })
        )
        HtmlLocator.click(HtmlLocator.getByRole(app, "button", { name: "Go" }))
      })
      yield* play(Effect.gen(function*() {
        const settings = yield* HtmlPlay.make(Settings, {})
        yield* settings.type(HtmlLocator.label("Zip code"), "10001")
        yield* settings.keydown(HtmlLocator.label("Zip code"), "Enter", {
          shift: true
        })
        yield* settings.click(HtmlLocator.role("checkbox", { name: "Agree" }))
        yield* settings.expect(HtmlLocator.label("Agree")).toBeChecked()
        yield* settings.expect(HtmlLocator.label("Off")).toHaveAttribute(
          "disabled"
        )
        yield* settings.click(HtmlLocator.role("button", { name: "Go" }))
        yield* settings.expect(log).toHaveText(browser!)
        yield* settings.click("Menu")
        yield* settings.click("Menu")
        yield* settings.expect(log).toHaveText(
          `${browser}|toggle:open|toggle:closed`
        )
      }))
      assert.strictEqual(
        browser,
        "zip:10001|key:Enter+shift|agree:true|submit:zip=10001&agree=on&via=go"
      )
    }))

  it.effect("a submit reads the fields as they were before the click's own message, and keeps what was entered", () =>
    Effect.gen(function*() {
      const browser = yield* inBrowser(Checkout, async (app) => {
        const zip = HtmlLocator.getByRole(app, "textbox", {
          name: "Zip"
        }) as HTMLInputElement
        HtmlLocator.type(zip, "rejected")
        const note = HtmlLocator.getByRole(app, "textbox", {
          name: "Note"
        }) as HTMLInputElement
        note.focus()
        await frame()
        assert.strictEqual(zip.value, "old")
        HtmlLocator.type(note, "hi")
        HtmlLocator.click(HtmlLocator.getByRole(app, "radio", { name: "M" }))
        HtmlLocator.click(
          HtmlLocator.getByRole(app, "button", { name: "Stop" })
        )
        HtmlLocator.click(
          HtmlLocator.getByRole(app, "button", { name: "Fill" })
        )
      })
      yield* play(Effect.gen(function*() {
        const checkout = yield* HtmlPlay.make(Checkout, {})
        yield* checkout.type(HtmlLocator.label("Zip"), "rejected")
        yield* checkout.expectIgnored()
        yield* checkout.expect(HtmlLocator.label("Zip")).toHaveValue("old")
        const focus = yield* Effect.exit(
          checkout.focus(HtmlLocator.label("Note"))
        )
        assert.match(
          Exit.isFailure(focus) ? Cause.pretty(focus.cause) : "",
          /nothing handles "focus"/
        )
        yield* checkout.type(HtmlLocator.label("Note"), "hi")
        yield* checkout.click(HtmlLocator.role("radio", { name: "M" }))
        yield* checkout.click("Stop")
        yield* checkout.click("Fill")
        yield* checkout.expect(log).toHaveText(browser!)
      }))
      assert.strictEqual(
        browser,
        "note:hi|size:m|stopped|fill|submit:zip=old&note=hi&size=m"
      )
    }))

  it.effect("a part's message counts as handled, and a key no part takes is ignored", () =>
    Effect.gen(function*() {
      const Toolbar = Html.component({
        name: "Toolbar",
        model: Schema.Null,
        message: Schema.Never
      })
        .make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            Menu(h, {
              props: { items: [] },
              view: (menu) =>
                h.div(
                  menu.trigger(h.button).children("Actions"),
                  h.p(menu.open ? "open" : "closed")
                )
            })
        })
      const toolbar = yield* HtmlPlay.make(Toolbar, {})
      yield* toolbar.keydown(Locator.text("Actions"), "Shift")
      yield* toolbar.expectIgnored()
      yield* toolbar.click("Actions")
      yield* toolbar.expect(Locator.tag("p")).toHaveText("open")
      const exit = yield* Effect.exit(toolbar.expectIgnored())
      assert.match(
        Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "",
        /produced a message/
      )
    }).pipe(play))

  it.effect("keydown resolves inherited editability and accepts full key details", () =>
    Effect.gen(function*() {
      const Keys = Html.component({
        name: "Keys",
        model: Schema.Array(Schema.String),
        message: Schema.String
      }).make({
        init: (): ReadonlyArray<string> => [],
        update: ($, entry) => [...$.model, entry],
        view: (h, entries) =>
          h.div.on(
            "keydown",
            ({ code, editable, key, repeat }) =>
              `${key}:${code}:${editable}:${repeat}`
          ).children(
            h.div.prop("contentEditable", "true").children(
              h.span.attr("id", "play-ce-child").children("Edit")
            ),
            h.output(entries.join(","))
          )
      })
      const p = yield* HtmlPlay.make(Keys, {})
      yield* p.keydown(Locator.attr("id", "play-ce-child"), "g")
      yield* p.keydown(Locator.attr("id", "play-ce-child"), "∑", {
        code: "KeyW",
        repeat: true,
        editable: false
      })
      yield* p.expect(log).toHaveText("g::true:false,∑:KeyW:false:true")
    }).pipe(play))

  it.effect("click sends pointerdown, mousedown, pointerup, mouseup, click in order, settles between press and release, and follows browser cancel rules", () =>
    Effect.gen(function*() {
      const Sequence = Html.component({
        name: "Sequence",
        model: Schema.Struct({
          log: Schema.Array(Schema.String),
          pressed: Schema.Boolean,
          gone: Schema.Boolean,
          off: Schema.Boolean
        }),
        message: Schema.String
      }).make({
        init: () => ({ log: [], pressed: false, gone: false, off: false }),
        update: ($, message) => ({
          log: [...$.model.log, message],
          pressed: $.model.pressed || message === "md",
          gone: $.model.gone || message === "remove-down",
          off: $.model.off || message === "disable-down"
        }),
        view: (h, model) =>
          h.div(
            h.form.on("submit", "submit").children(
              h.button.on("pointerdown", "pd")
                .on("mousedown", "md")
                .on("pointerup", ({ pointerId }) => `pu${pointerId}`)
                .on("mouseup", ({ pointerId }) => `mu${pointerId}`)
                .on("click", model.pressed ? "ck-down" : "ck-up")
                .children(model.pressed ? "AllDown" : "All"),
              h.button.on("pointerdown", "pd-cancel", { preventDefault: true })
                .on("mousedown", "md")
                .on("pointerup", "pu")
                .on("mouseup", "mu")
                .on("click", "ck")
                .children("CancelPD"),
              h.button.on("pointerdown", "pd")
                .on("mousedown", "md-cancel", { preventDefault: "always" })
                .on("mouseup", "mu-cancel", { preventDefault: "always" })
                .on("click", "ck")
                .children("CancelMouse")
            ),
            model.gone
              ? undefined
              : h.div(
                h.button.attr("type", "button")
                  .on("mousedown", "remove-down")
                  .on("mouseup", "remove-up")
                  .on("click", "remove-click")
                  .children("Remove")
              ),
            h.button.attr("type", "button")
              .disabled(model.off)
              .on("mousedown", "disable-down")
              .on("mouseup", "disable-up")
              .on("click", "disable-click")
              .children("Disable"),
            h.span("Unhandled"),
            h.output(model.log.join("|"))
          )
      })
      const p = yield* HtmlPlay.make(Sequence, {})
      yield* p.click("All")
      yield* p.expect(log).toHaveText("pd|md|pu1|mu-1|ck-down|submit")
      yield* p.click("CancelPD")
      yield* p.expect(log).toHaveText(/\|pd-cancel\|pu\|ck\|submit$/)
      yield* p.click("CancelMouse")
      yield* p.expect(log).toHaveText(
        /\|pd\|md-cancel\|mu-cancel\|ck\|submit$/
      )
      yield* p.click("Remove")
      yield* p.expect(log).toHaveText(/\|remove-down$/)
      yield* p.click("Disable")
      yield* p.expect(log).toHaveText(/\|disable-down$/)
      const exit = yield* Effect.exit(p.click("Unhandled"))
      assert.match(
        Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "",
        /nothing handles "click"/
      )
    }).pipe(play))

  it.effect("a press the parent captures sends the release, the click and the defaults to the parent, even when the press removes the child", () =>
    Effect.gen(function*() {
      const p = yield* HtmlPlay.make(Panes, {})
      yield* p.click("Grab")
      yield* p.expect(log).toHaveText("grab|up|ck")
      yield* p.click("Pass")
      yield* p.expect(log).toHaveText("grab|up|ck|pass|submit")
      yield* p.click("Drop")
      yield* p.expect(log).toHaveText(/\|submit\|drop\|drop up$/)
    }).pipe(play))

  it.effect("clicking label text clicks its control once", () =>
    Effect.gen(function*() {
      const Labels = Html.component({
        name: "Labels",
        model: Schema.Array(Schema.String),
        message: Schema.String
      }).make({
        init: (): ReadonlyArray<string> => [],
        update: ($, message) => [...$.model, message],
        view: (h, model) =>
          h.div(
            h.label(
              h.button.attr("type", "button").on("click", "a").children("A"),
              h.span("Wrapped text")
            ),
            h.label.attr("for", "b").children("External text"),
            h.button.attrs({ type: "button", id: "b" }).on("click", "b")
              .children("B"),
            h.output(model.join("|"))
          )
      })
      const p = yield* HtmlPlay.make(Labels, {})
      yield* p.click("Wrapped text")
      yield* p.click("External text")
      yield* p.expect(log).toHaveText("a|b")
    }).pipe(play))

  it.effect("a part's preventDefault: true cancels only when the part's own handler sends", () =>
    Effect.gen(function*() {
      const Guard = Html.component({
        name: "Guard",
        model: Schema.Null,
        message: Schema.String
      }).make({
        init: () => null,
        update: ($) => $.model,
        parts: (p) => ({
          root: p.part(
            "button",
            (b) => b.on("click", () => undefined, { preventDefault: true })
          )
        })
      })
      const Form = Html.component({
        name: "Form",
        model: Schema.Array(Schema.String),
        message: Schema.String
      }).make({
        init: (): ReadonlyArray<string> => [],
        update: ($, message) => [...$.model, message],
        view: (h, model) =>
          h.div(
            h.form.on("submit", "submit").children(
              Guard(h, {
                key: "guard",
                view: (guard) =>
                  guard.root(h.button).on("click", "ck").children("Go")
              })
            ),
            h.output(model.join("|"))
          )
      })
      const p = yield* HtmlPlay.make(Form, {})
      yield* p.click("Go")
      yield* p.expect(log).toHaveText("ck|submit")
    }).pipe(play))

  it.effect("keydown on the document settles without advancing TestClock, and fails when nothing listens", () =>
    Effect.gen(function*() {
      const start = yield* Clock.currentTimeMillis
      const p = yield* HtmlPlay.make(Shortcuts, {})
      yield* p.keydown("document", "ArrowUp")
      assert.strictEqual(p.root.text(), "ArrowUp")
      assert.strictEqual(yield* Clock.currentTimeMillis, start)
      const quiet = yield* HtmlPlay.make(Checkout, {})
      const missing = yield* Effect.exit(quiet.keydown("document", "a"))
      assert.match(
        Exit.isFailure(missing) ? Cause.pretty(missing.cause) : "",
        /nothing listens for "keydown" on the document/
      )
    }).pipe(play))

  it.effect("keySequences keeps its prefix across updates, and drops it when the key switches to shortcuts", () =>
    Effect.gen(function*() {
      const App = Html.component({
        name: "KeySequencePlay",
        model: Schema.Struct({
          sequences: Schema.Boolean,
          log: Schema.Array(Schema.String)
        }),
        message: Schema.String
      }).make({
        init: () => ({ sequences: false, log: [] }),
        update: ($, entry) =>
          entry === "switch"
            ? { ...$.model, sequences: !$.model.sequences }
            : { ...$.model, log: [...$.model.log, entry] },
        view: (h, model) =>
          h.div(
            h.button.on("click", "switch").children("Switch"),
            h.button.on("click", "ping").children("Ping"),
            h.output(model.log.join(","))
          ),
        subscriptions: ({ model }) => [
          model.sequences
            ? HtmlSubscription.keySequences([{
              keys: ["g", "l"],
              message: "list"
            }])
            : HtmlSubscription.shortcuts([{ key: "/", message: "search" }])
        ]
      })

      const p = yield* HtmlPlay.make(App, {})
      // The keydown listener was attached for `shortcuts`.
      yield* p.click("Switch")
      yield* p.keydown("document", "g")
      yield* p.click("Ping")
      yield* p.keydown("document", "l")
      yield* p.expect(log).toHaveText("ping,list")
      yield* p.keydown("document", "g")
      yield* p.click("Switch")
      yield* p.click("Switch")
      yield* p.keydown("document", "l")
      yield* p.expectIgnored()
    }).pipe(play))

  it.effect("fromCase mounts a Case and returns an HtmlPlay", () =>
    Effect.gen(function*() {
      const cases = Case.make(TodoItem, {
        open: { props: { todo: { id: "t1", title: "Buy milk", done: false } } }
      })
      const p = yield* HtmlPlay.fromCase(cases.open)
      yield* p.expect(HtmlLocator.role("button", { name: "Delete Buy milk" }))
        .toExist()
    }).pipe(play))

  it.effect("mounted ends a child's mount and sends its message to the child", () =>
    Effect.gen(function*() {
      const Page = Html.component({
        name: "Page",
        model: Schema.Number,
        message: Schema.Number
      }).make({
        init: () => 0,
        update: (_, count) => count,
        view: (h, count) =>
          h.main(
            Counter(h, { props: { label: "add" }, onEmit: (n) => n }),
            h.output(String(count))
          )
      })
      const p = yield* HtmlPlay.make(Page, {})
      yield* p.click("add 0")
      yield* p.expect(HtmlLocator.role("button")).toHaveText("add 1")
      yield* p.expect(log).toHaveText("1")
      yield* p.mounted(Focus, "BUTTON")
      yield* p.expect(Locator.tag("p")).toHaveText("add:BUTTON")
    }).pipe(play))

  it.effect("mounted refuses several matching mounts, and a locator picks one", () =>
    Effect.gen(function*() {
      const Pair = Html.component({
        name: "Pair",
        model: Schema.Null,
        message: Schema.Never
      }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          h.main(
            Counter(h, { key: "a", props: { label: "a" } }),
            Counter(h, { key: "b", props: { label: "b" } })
          )
      })
      const p = yield* HtmlPlay.make(Pair, {})
      const exit = yield* Effect.exit(p.mounted(Focus, "BUTTON"))
      const failure = Exit.isFailure(exit) ? Cause.pretty(exit.cause) : ""
      assert.match(failure, /Counter\[a\]/)
      assert.match(failure, /Counter\[b\]/)
      yield* p.mounted(
        HtmlLocator.role("button", { name: "b 0" }),
        Focus,
        "BUTTON"
      )
      yield* p.expect(Locator.text("a:")).toExist()
      yield* p.expect(Locator.text("b:BUTTON")).toExist()
    }).pipe(play))
})
