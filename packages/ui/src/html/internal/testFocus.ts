/** @internal */
import type * as TestHost from "../../testing/TestHost.ts"

/**
 * What `HtmlPlay` drives on a `TestHtmlHost`: `active` is the element with
 * focus, `input` records whether
 * the user last acted with a pointer, so focus moved after a press shows no
 * focus ring. `move` moves focus as `focus` and `blur` do, to an element
 * that can take it, and returns whether a handler produced a message, or
 * `undefined` when no handler heard it.
 *
 * @internal
 */
export interface Control {
  readonly active: () => TestHost.TestElement | undefined
  readonly input: (pointer: boolean) => void
  readonly move: (to: TestHost.TestElement | undefined) => boolean | undefined
}

/** @internal */
export const controls = new WeakMap<object, Control>()
