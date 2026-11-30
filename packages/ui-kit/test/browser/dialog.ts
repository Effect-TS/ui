import { UiSchema } from "@effect/ui"
import { Dialog } from "@effect/ui-kit"
import { BrowserHost, Html } from "@effect/ui/html"
import { Effect, Layer, Schema } from "effect"

const search = new URLSearchParams(location.search)
const Message = UiSchema.TaggedEnum({ RequestedClose: {}, SwitchedModal: {} })

const Page = Html.component({
  name: "Page",
  props: Schema.Struct({}),
  model: Schema.Struct({ open: Schema.Boolean, modal: Schema.Boolean }),
  message: Message
}).make({
  init: () => ({ open: true, modal: !search.has("trapFocus") }),
  update: {
    RequestedClose: ($) => $.evolve({ open: false }),
    SwitchedModal: ($) => $.evolve({ modal: !$.model.modal })
  },
  view: (h, model) =>
    Dialog(h, {
      props: {
        open: model.open,
        holdExit: search.has("holdExit"),
        modal: model.modal || "trap-focus"
      },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => Message.RequestedClose(),
        Settled: () => undefined
      },
      view: (dialog) =>
        h.div(
          dialog.portal(h.div)?.children(
            dialog.popup(h.div).children(
              h.input,
              h.button.on("click", Message.SwitchedModal())
            )
          )
        )
    })
})

const root = document.getElementById("root")!
const mode = search.get("shadow")
// The check reaches a closed root through this global.
const shadow = mode === null ? undefined : root.attachShadow({
  mode: mode === "closed" ? "closed" : "open"
})
Object.assign(globalThis, { shadow })

BrowserHost.mount(
  Page,
  {},
  shadow?.appendChild(document.createElement("div")) ?? root
).pipe(Layer.launch, Effect.runFork)
