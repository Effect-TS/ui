/**
 * Toasts from code outside the component tree, such as an Effect service
 * that reports a lost connection or a finished background sync.
 *
 * A service posts to the `Toaster` its Layer gives it, with `add`,
 * `update` and `close`, which mirror `RequestedAdd`, `RequestedUpdate`
 * and `RequestedClose`. A `ToasterRelay`, rendered once inside a
 * `ToastProvider`'s closure, passes each request to that provider. The
 * provider that shows a service's toast is the one above the relay, and a
 * relay rendered outside a provider's closure doesn't compile. Provide
 * `Toaster.layer` on the component that owns its lifetime, usually the root.
 *
 * Nothing here is part of `ToastProvider`, so an app that never toasts from
 * a service doesn't bundle it.
 *
 * **Example** (A service that toasts on its own)
 *
 * ```ts import.meta.vitest
 * import { Component } from "@effect/ui"
 * import { Html } from "@effect/ui/html"
 * import { Toaster, ToasterRelay, ToastProvider } from "@effect/ui-kit"
 * import { Effect, Option, Schema, Stream } from "effect"
 *
 * const App = Html.component({
 *   name: "App",
 *   model: Schema.Null,
 *   message: Schema.Never
 * }).make({
 *   init: () => null,
 *   update: ($) => $.model,
 *   view: (h) =>
 *     ToastProvider(h, {
 *       view: (toastProvider) =>
 *         h.div(
 *           ToasterRelay(h, {}),
 *           toastProvider.viewport(h.div).children(
 *             toastProvider.toasts.map((toast) =>
 *               toastProvider.root({ element: h.div, toast }).children(toast.title)
 *             )
 *           )
 *         )
 *     })
 * })
 *
 * // The root owns the Toaster, so every service below it posts to this app.
 * export const Root = Component.provide(App, Toaster.layer)
 *
 * // A service posts, here before any relay listens: the request waits for one.
 * const first = await Effect.gen(function*() {
 *   const toaster = yield* Toaster
 *   yield* toaster.add({ id: "offline", title: "Working offline", type: "error" })
 *   return yield* Stream.runHead(toaster.requests)
 * }).pipe(Effect.provide(Toaster.layer), Effect.runPromise)
 *
 * Option.getOrThrow(first)._tag // => "RequestedAdd"
 * ```
 *
 * @stability experimental
 * @since 0.1.0
 */
import type * as Component from "@effect/ui/Component"
import * as Html from "@effect/ui/html/Html"
import * as Subscription from "@effect/ui/Subscription"
import * as View from "@effect/ui/View"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Queue from "effect/Queue"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import { type ToastData, ToastProvider } from "./Toast.ts"

/**
 * What a `Toaster` posts to a `ToastProvider`: `RequestedAdd`,
 * `RequestedUpdate` or `RequestedClose`.
 *
 * @stability experimental
 * @category models
 * @since 0.1.0
 */
export type ToastRequest = Component.Shared.Receives<typeof ToastProvider>

/**
 * Posts toasts to the `ToastProvider` above the app's `ToasterRelay`.
 *
 * **Details**
 *
 * - `add` shows a toast, or replaces the one with the same `id`.
 * - `update` changes the fields it names on the toast `id`.
 * - `close` closes the toast `id`.
 * - `requests` is every request posted, in order. The relay reads it, as can
 *   an app's own forwarder or a test.
 *
 * A request posted while no relay listens, before the first mount or during
 * a server render, waits in the Toaster for one. It keeps the newest 16 and
 * drops the oldest. A toast's add comes before its updates, so an update left
 * without its add finds no toast and does nothing, and a loading toast is
 * never left without the update that resolves it.
 *
 * Each request goes to one reader of `requests`: render one relay per
 * Toaster.
 *
 * @stability experimental
 * @category services
 * @since 0.1.0
 */
export class Toaster extends Context.Service<Toaster, {
  readonly add: (toast: ToastData) => Effect.Effect<void>
  readonly update: (changes: ToastData) => Effect.Effect<void>
  readonly close: (id: string) => Effect.Effect<void>
  readonly requests: Stream.Stream<ToastRequest>
}>()("@effect/ui-kit/Toaster") {
  /**
   * A Toaster for the services below the component that provides it.
   *
   * @stability experimental
   * @since 0.1.0
   */
  static readonly layer: Layer.Layer<Toaster> = Layer.effect(
    this,
    Effect.map(Queue.sliding<ToastRequest>(16), (queue) => {
      const post = (request: ToastRequest) =>
        Effect.asVoid(Queue.offer(queue, request))
      return Toaster.of({
        add: (toast) => post({ _tag: "RequestedAdd", toast }),
        update: (changes) => post({ ...changes, _tag: "RequestedUpdate" }),
        close: (id) => post({ _tag: "RequestedClose", id }),
        requests: Stream.fromQueue(queue)
      })
    })
  )
}

const relayed = [
  Subscription.make(
    "Toaster",
    Stream.unwrap(Toaster.useSync((toaster) => toaster.requests))
  )
]

/**
 * Shows the `Toaster`'s requests in the `ToastProvider` above it. Render
 * it once, inside the provider's closure. It draws nothing.
 *
 * @stability experimental
 * @category components
 * @since 0.1.0
 */
export const ToasterRelay = Html.component({
  name: "ToasterRelay",
  model: Schema.Null,
  message: ToastProvider.receives
}).make({
  init: () => null,
  update: ($, request) => $.send(ToastProvider, request),
  subscriptions: () => relayed,
  view: () => View.text("")
})
