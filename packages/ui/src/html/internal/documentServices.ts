import * as Context from "effect/Context"
import * as queryCore from "../../internal/queryCore.ts"
import type * as Query from "../../Query.ts"
import * as Html from "../Html.ts"
import type * as HtmlSubscription from "../HtmlSubscription.ts"
import * as files from "./files.ts"
import * as frames from "./frames.ts"
import * as globalEvents from "./globalEvents.ts"
import * as images from "./images.ts"
import * as mediaQueries from "./mediaQueries.ts"
import * as modals from "./modals.ts"
import { noteKey, payloadOf } from "./payload.ts"

interface Subscriber {
  readonly listener: (value: boolean) => void
}

// Listens only while subscribed, once per document however many roots
// subscribe. Unsubscribed, it reads the document directly.
const signal = (
  target: EventTarget | null,
  names: ReadonlyArray<string>,
  read: (event?: Event) => boolean
): Query.Signal => {
  const listeners = new Set<Subscriber>()
  let current = true
  // Each change with the listeners subscribed when it happened. A change made
  // while one is delivered waits here, so every listener hears them in order.
  let queue: Array<readonly [boolean, ReadonlyArray<Subscriber>]> | undefined
  const on = (event: Event) => {
    const value = read(event)
    if (value === current) return
    current = value
    const change = [value, Array.from(listeners)] as const
    if (queue !== undefined) return void queue.push(change)
    queue = [change]
    for (const [next, subscribed] of queue) {
      for (const sub of subscribed) {
        if (!listeners.has(sub)) continue
        // A throw is reported, as a DOM listener's is, so the rest still hear.
        try {
          sub.listener(next)
        } catch (error) {
          queueMicrotask(() => {
            throw error
          })
        }
      }
    }
    queue = undefined
  }
  return {
    get: () => listeners.size === 0 ? read() : current,
    subscribe: (listener) => {
      if (listeners.size === 0) {
        current = read()
        for (const name of names) target?.addEventListener(name, on)
      }
      const sub = { listener }
      listeners.add(sub)
      return () => {
        if (!listeners.delete(sub) || listeners.size > 0) return
        for (const name of names) target?.removeEventListener(name, on)
      }
    }
  }
}

const signals = new WeakMap<
  Document,
  readonly [visibility: Query.Signal, connectivity: Query.Signal]
>()

const signalsOf = (document: Document) => {
  let pair = signals.get(document)
  if (pair === undefined) {
    const view = document.defaultView
    pair = [
      signal(
        document,
        ["visibilitychange"],
        () => document.visibilityState !== "hidden"
      ),
      signal(
        view,
        ["online", "offline"],
        (event) =>
          event === undefined
            ? view?.navigator?.onLine !== false
            : event.type === "online"
      )
    ]
    signals.set(document, pair)
  }
  return pair
}

const isInput = (event: Event, view: Window & typeof globalThis): boolean =>
  event.isTrusted &&
  (event instanceof view.MouseEvent || event instanceof view.KeyboardEvent ||
    (typeof view.TouchEvent === "function" && event instanceof view.TouchEvent))

const globalEventsOf = (
  document: Document,
  held: () => boolean
): HtmlSubscription.GlobalEvents => ({
  listen: (target, name, { capture, custom }, listener) => {
    const on = target === "document" ? document : document.defaultView
    if (on === null) return () => {}
    const view = document.defaultView
    const f = (event: Event) =>
      view !== null && held() && isInput(event, view) ? undefined : listener(
        {
          ...(custom === true
            ? { detail: (event as CustomEvent).detail ?? null }
            : payloadOf(
              name,
              event,
              event.target,
              document.documentElement,
              undefined
            ) as object),
          defaultPrevented: event.defaultPrevented,
          timeStamp: event.timeStamp,
          modal: modals.open(document)
        },
        () => event.preventDefault()
      )
    // Each subscription needs its own listener; browsers deduplicate shared callbacks.
    const note = !custom && name === "keyup"
      ? (event: Event) => noteKey(event)
      : undefined
    if (note !== undefined) {
      on.addEventListener("keydown", note, true)
      on.addEventListener("keyup", note, true)
    }
    on.addEventListener(name, f, { capture })
    return () => {
      on.removeEventListener(name, f, { capture })
      if (note !== undefined) {
        on.removeEventListener("keydown", note, true)
        on.removeEventListener("keyup", note, true)
      }
    }
  }
})

const framesOf = (document: Document): HtmlSubscription.AnimationFrames => {
  const view = document.defaultView
  return {
    now: () => view?.performance.now() ?? 0,
    listen: (listener) => {
      if (view === null || typeof view.requestAnimationFrame !== "function") {
        return () => {}
      }
      const frame = (time: number) => {
        id = view.requestAnimationFrame(frame)
        listener(time)
      }
      let id = view.requestAnimationFrame(frame)
      return () => view.cancelAnimationFrame(id)
    }
  }
}

const mediaQueriesOf = (
  document: Document
): HtmlSubscription.MediaQueries => {
  const view = document.defaultView
  if (view === null || typeof view.matchMedia !== "function") {
    return mediaQueries.silent
  }
  return {
    matches: (query) => view.matchMedia(query).matches,
    listen: (query, listener) => {
      const list = view.matchMedia(query)
      const onChange = (event: MediaQueryListEvent) => listener(event.matches)
      list.addEventListener("change", onChange)
      return () => list.removeEventListener("change", onChange)
    }
  }
}

/** @internal */
export const make = (
  document: Document,
  htmlHost: Context.Service.Shape<typeof Html.Host>,
  held: () => boolean
): Context.Context<any> => {
  const [visibility, connectivity] = signalsOf(document)
  return Context.make(Html.Host, htmlHost).pipe(
    Context.add(queryCore.Visibility, visibility),
    Context.add(queryCore.Connectivity, connectivity),
    Context.add(globalEvents.GlobalEvents, globalEventsOf(document, held)),
    Context.add(frames.AnimationFrames, framesOf(document)),
    Context.add(mediaQueries.MediaQueries, mediaQueriesOf(document)),
    Context.add(images.Images, {
      load: (source) => images.loader!(document, source)
    }),
    Context.add(files.Files, {
      pick: (options) => files.browser!.pick(document, htmlHost, options),
      download: (file) => files.browser!.download(document, file)
    })
  )
}
