/**
 * How the test tools deliver a document or window event: `HtmlScene`'s
 * `fireDocument`, `fireCustomEvent` and `fireWindow`, and
 * `TestGlobalEvents`' `fire` and `fireCustomEvent`.
 *
 * @internal
 */
import * as scene from "../../internal/scene.ts"
import * as defaults from "./defaults.ts"

/** @internal */
export type Listener = (payload: unknown, preventDefault: () => void) => void

const key = defaults.keyPayload("", undefined)
const pointerEvents: ReadonlySet<string> = new Set([
  "click",
  "pointerup",
  "pointercancel"
])

/**
 * Fires `event` at the capture listeners, then at the bubble ones, and
 * returns whether one cancelled the default.
 *
 * `listening` is asked for a phase's listeners as the phase starts, as a
 * browser reads them, so a bubble listener the capture phase added hears the
 * event. Each gets `given` over a key's or a pointer's defaults and a
 * `timeStamp` of `0`, with `defaultPrevented` true when given so or once an
 * earlier listener cancelled.
 *
 * `atTarget` runs between the phases, as the event reaching the element it
 * started at, and returns whether that cancelled the default.
 *
 * @internal
 */
export const fire = (
  event: string,
  given: object | undefined,
  listening: (capture: boolean) => Iterable<Listener>,
  atTarget?: () => boolean
): boolean => {
  const defaults = event === "keydown" || event === "keyup"
    ? key
    : event === "mousedown" || event === "mouseup"
    ? scene.mouse
    : pointerEvents.has(event)
    ? scene.pointer
    : undefined
  const prevented =
    (given as { readonly defaultPrevented?: unknown } | undefined)
      ?.defaultPrevented === true
  let cancelled = false
  const preventDefault = () => {
    cancelled = true
  }
  for (const capture of [true, false]) {
    if (!capture && atTarget?.() === true) cancelled = true
    for (const listener of listening(capture)) {
      listener({
        modal: false,
        ...defaults,
        timeStamp: 0,
        ...given,
        defaultPrevented: prevented || cancelled
      }, preventDefault)
    }
  }
  return cancelled
}

/**
 * Each document `TestGlobalEvents.make` creates, firing `event` on it with
 * `atTarget` as `fire` takes it.
 *
 * @internal
 */
export const documents = new WeakMap<
  object,
  (event: string, payload: object, atTarget: () => boolean) => boolean
>()

export const custom = (
  given: { readonly detail?: unknown } | undefined
): object => ({
  ...given,
  detail: given?.detail ?? null
})
