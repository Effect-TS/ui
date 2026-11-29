import { Html } from "@effect/ui/html"
import { Schema } from "effect"

/**
 * A button wrapped in its label, and a button its label names with `for`. Each button's click sends its id.
 */
export const Labels = Html.component({
  name: "Labels",
  model: Schema.Array(Schema.String),
  message: Schema.String
}).make({
  init: (): ReadonlyArray<string> => [],
  update: ($, message) => [...$.model, message],
  view: (h, model) =>
    h.div(
      h.label(
        h.button.attrs({ type: "button", id: "a" }).on("click", "a").children(
          "A"
        ),
        h.span("Wrapped text")
      ),
      h.label.attr("for", "b").children("External text"),
      h.button.attrs({ type: "button", id: "b" }).on("click", "b").children(
        "B"
      ),
      h.output(model.join("|"))
    )
})
