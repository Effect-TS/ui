/**
 * Follows a drag on an element and decides whether the swipe dismissed it,
 * for a banner, a notification or a list row that swipes away.
 *
 * `ToastProvider` swipes its toasts with the same tracker. Use this module
 * for an element of your own.
 *
 * `TrackSwipe` is a stream mount for the element. It writes the drag on the
 * element as inline style, and reports a `Started`, then either a
 * `Cancelled` or a `Dismissed` with the direction. The mount decides at the
 * release, from `distance` and `velocity` in its args, because the element
 * has to keep its movement or lose it before the browser paints again, and
 * `update` runs later than that.
 *
 * **Swiping**
 *
 * A press with a finger, a pen or the primary mouse button is followed,
 * unless it starts on a button, a link, a form control or anything with
 * `data-swipe-ignore`, the element included.
 *
 * - After 6px the drag locks to the axis it moved furthest along. When no
 *   direction uses that axis, the press is dropped and nothing is reported.
 * - At the lock the mount reports `Started`.
 * - A release in one of the `directions` dismisses once the drag has moved
 *   `distance` px, or 10px while still moving at `velocity` px/ms. The
 *   mount reports `Dismissed` with the direction.
 * - Any other end reports `Cancelled`: a release that is too short and too
 *   slow or against the directions, a cancelled pointer, a lost pointer
 *   capture or the window losing focus.
 * - New args start the tracking over. A swipe in progress is put back and
 *   reported as `Cancelled`.
 *
 * **What the mount writes**
 *
 * On its element:
 *
 * - `touch-action`, inline, while it runs: `none` when the directions use
 *   both axes, `pan-y` when they are all horizontal and `pan-x` when they
 *   are all vertical, so the browser keeps the pan along the axis no
 *   direction uses. With no directions, and when the mount ends, the inline
 *   value it found is put back.
 * - While dragging, inline `transition: none`, and `--swipe-movement-x` or
 *   `--swipe-movement-y` in px. Movement in a direction that isn't allowed
 *   is damped.
 * - On `Cancelled`, the movement is removed and the transition restored, so
 *   the element goes back with its own transition.
 * - On `Dismissed`, the transition is restored, the movement stays and
 *   `data-swipe-direction` holds the direction, so the exit can continue
 *   from where the finger left the element.
 *
 * What a dismissal leaves stays until the next swipe on the element starts.
 * The mount ending doesn't remove it, so a view that drops the mount while
 * the element exits doesn't disturb the exit. A swipe in progress when the
 * mount ends is put back.
 *
 * The mount doesn't write `data-swiping`. Render it from `Started` and the
 * two ends when a style needs it.
 *
 * **Styling**
 *
 * The element moves with `translate: var(--swipe-movement-x, 0px)
 * var(--swipe-movement-y, 0px)` and a `transition` on `translate`. For the
 * exit, style `[data-swipe-direction="right"]` with
 * `translate: calc(var(--swipe-movement-x) + 100%)`, and the other
 * directions alike.
 *
 * **Gotchas**
 *
 * - It is for elements whose content doesn't scroll along the swipe axis. A
 *   sheet with scrolling content is a `Drawer`.
 * - A swipe never starts from a button, a link or a form control, so a row
 *   that is itself a link can't be swiped.
 * - A dismissal is final: the mount expects the element to leave. To keep
 *   the element after all, render it under a new key.
 * - The movement starts at 0, and either dismisses or goes back. A row that
 *   snaps open to show actions isn't covered.
 * - An exiting element can be grabbed again. Pass `directions: []` while it
 *   exits to prevent that.
 *
 * **Example** (A banner that swipes away to either side)
 *
 * ```ts import.meta.vitest
 * import { Mount, UiSchema } from "@effect/ui"
 * import { Html, HtmlServer } from "@effect/ui/html"
 * import { Swipe } from "@effect/ui-kit"
 * import { Effect, Schema } from "effect"
 *
 * const BannerMessage = UiSchema.TaggedEnum({
 *   Swiped: { event: Swipe.Event },
 *   FinishedTransition: {}
 * })
 *
 * const Banner = Html.component({
 *   name: "Banner",
 *   model: Schema.Struct({ status: Schema.Literals(["shown", "leaving", "gone"]) }),
 *   message: BannerMessage
 * }).make({
 *   init: () => ({ status: "shown" }),
 *   update: {
 *     Swiped: ($, { event }) => event._tag === "Dismissed" ? { status: "leaving" } : $.model,
 *     // A cancelled swipe going back ends a transition too.
 *     FinishedTransition: ($) => $.model.status === "leaving" ? { status: "gone" } : $.model
 *   },
 *   view: (h, model) =>
 *     model.status === "gone"
 *       ? null
 *       : h.div.class("banner")
 *         .on("transitionend", () => BannerMessage.FinishedTransition())
 *         .onMount(
 *           // No directions while it leaves, so it can't be grabbed again.
 *           Swipe.TrackSwipe({ directions: model.status === "shown" ? ["left", "right"] : [] }).pipe(
 *             Mount.map((event) => BannerMessage.Swiped({ event }))
 *           )
 *         )
 *         .children("Saved to your library")
 * })
 *
 * const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Banner, {}))
 * if (!html.includes("class=\"banner\"")) throw new Error("the banner isn't drawn")
 * ```
 *
 * @stability experimental
 * @since 0.1.0
 */
import * as Mount from "@effect/ui/Mount"
import * as Effect from "effect/Effect"
import * as Queue from "effect/Queue"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import { isHorizontal, swipe, SwipeDirection } from "./internal/swipe.ts"

/**
 * The directions a swipe can dismiss in.
 *
 * @stability experimental
 * @category schemas
 * @since 0.1.0
 */
export const Direction = SwipeDirection

/**
 * A direction a swipe can dismiss in.
 *
 * @stability experimental
 * @category models
 * @since 0.1.0
 */
export type Direction = typeof Direction.Type

/**
 * What `TrackSwipe` reports: `Started` when a drag locks to an axis, then
 * exactly one of `Cancelled` and `Dismissed`.
 *
 * **Details**
 *
 * - `Started`: the element follows the pointer from here.
 * - `Cancelled`: the swipe didn't dismiss, and the element goes back.
 * - `Dismissed`: the swipe dismissed the element in `direction`, so one
 *   mount can archive on a left swipe and delete on a right one.
 *
 * @stability experimental
 * @category schemas
 * @since 0.1.0
 */
export const Event = Schema.Union([
  Schema.TaggedStruct("Started", {}),
  Schema.TaggedStruct("Cancelled", {}),
  Schema.TaggedStruct("Dismissed", { direction: Direction })
])

/**
 * What `TrackSwipe` reports about a swipe.
 *
 * @stability experimental
 * @category models
 * @since 0.1.0
 */
export type Event = typeof Event.Type

/**
 * Options for `TrackSwipe`.
 *
 * **Details**
 *
 * - `directions`: the directions a swipe dismisses in. The element follows
 *   a drag along their axes only. Empty, nothing is followed.
 * - `distance`: the px a drag has moved for its release to dismiss. 40 when
 *   left out.
 * - `velocity`: the speed, in px/ms, at which a release dismisses short of
 *   `distance`, once the drag has moved 10px. 0.5 when left out.
 *
 * @stability experimental
 * @category schemas
 * @since 0.1.0
 */
export const TrackSwipeArgs = Schema.Struct({
  directions: Schema.Array(Direction),
  distance: Schema.optional(Schema.Number),
  velocity: Schema.optional(Schema.Number)
})

/**
 * The args of `TrackSwipe`.
 *
 * @stability experimental
 * @category models
 * @since 0.1.0
 */
export type TrackSwipeArgs = typeof TrackSwipeArgs.Type

const sameArgs = Schema.toEquivalence(TrackSwipeArgs)

const movementX = "--swipe-movement-x"
const movementY = "--swipe-movement-y"

/**
 * The body of `TrackSwipe`: the Stream of a node's swipe `Event`s, which
 * follows the swipes on the node as it runs.
 *
 * **Details**
 *
 * An element takes one mount. To do more on the element than swipe it, pass
 * `Mount.makeStream` a body that merges this Stream with its own. The
 * arguments are the ones a body gets: the node, the args and the Stream of
 * later args.
 *
 * @stability experimental
 * @category mounts
 * @since 0.1.0
 */
export const trackSwipe = (
  node: HTMLElement,
  args: TrackSwipeArgs,
  changes: Stream.Stream<TrackSwipeArgs> = Stream.empty
): Stream.Stream<Event> =>
  Stream.callback<Event>((queue) => {
    const style = node.style
    // The inline value to put back, as the view rendered it.
    const touchAction = style.touchAction
    let current = args
    let swiping = false
    let stop: (() => void) | undefined
    const report = (event: Event) => Queue.offerUnsafe(queue, event)
    const clear = () => {
      style.removeProperty(movementX)
      style.removeProperty(movementY)
    }
    // Stops following presses. A swipe this cuts off goes back.
    const cut = () => {
      stop?.()
      if (swiping) clear()
    }
    const onSwipe: Parameters<typeof swipe>[4] = (event) => {
      swiping = event._tag === "StartedSwipe"
      if (swiping) {
        // What the last dismissal left, before this swipe's movement.
        clear()
        node.removeAttribute("data-swipe-direction")
      }
      report(
        event._tag === "StartedSwipe"
          ? { _tag: "Started" }
          : event.dismissed
          ? { _tag: "Dismissed", direction: event.direction }
          : { _tag: "Cancelled" }
      )
    }
    const start = () => {
      const { directions, distance, velocity } = current
      const horizontal = directions.some(isHorizontal)
      const vertical = !directions.every(isHorizontal)
      // The browser keeps the pan along an axis no direction uses.
      style.touchAction = horizontal
        ? (vertical ? "none" : "pan-y")
        : vertical
        ? "pan-x"
        : touchAction
      stop = horizontal || vertical
        ? swipe(
          node,
          directions,
          movementX,
          movementY,
          onSwipe,
          distance,
          velocity
        )
        : undefined
    }
    return Effect.acquireRelease(
      Effect.sync(start).pipe(
        Effect.tap(() =>
          Effect.forkScoped(Stream.runForEach(changes, (next) =>
            Effect.sync(() => {
              if (sameArgs(next, current)) return
              current = next
              cut()
              if (swiping) report({ _tag: "Cancelled" })
              swiping = false
              start()
            })))
        )
      ),
      () =>
        Effect.sync(() => {
          cut()
          style.touchAction = touchAction
        })
    )
  })

/**
 * A stream mount that follows the swipes on its element while it runs. Issue
 * it on the element that swipes away, and map each `Event` it reports to a
 * message.
 *
 * **Details**
 *
 * The drag itself goes straight to the element's inline style, so following
 * the pointer renders nothing. The module's JSDoc lists what the mount
 * writes, when a swipe dismisses and what it leaves on the element.
 *
 * New args start the tracking over, and a swipe in progress is reported as
 * `Cancelled`.
 *
 * A `Scene` has no pointer, so send an `Event` there with
 * `mounted(Swipe.TrackSwipe, event)`.
 *
 * @stability experimental
 * @category mounts
 * @since 0.1.0
 */
export const TrackSwipe = Mount.makeStream("TrackSwipe", {
  args: TrackSwipeArgs
}, trackSwipe)
