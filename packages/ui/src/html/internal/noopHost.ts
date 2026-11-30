/** @internal */
import type * as Context from "effect/Context"
import type * as Html from "../Html.ts"

/**
 * An `Html.Host` with nothing to act on, as on the server: every operation
 * does nothing, `measure` returns an empty box, and `requestSubmit` and
 * `showPicker` return `false`.
 *
 * @internal
 */
export const noopHost: Context.Service.Shape<typeof Html.Host> = {
  focus: () => {},
  blur: () => {},
  scrollIntoView: () => {},
  measure: () => ({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0
  }),
  select: () => {},
  requestSubmit: () => false,
  showPicker: () => false
}
