/**
 * A fake `Html.Host` for tests on `TestHost`, which tracks the element with
 * focus as a browser does.
 *
 * `HtmlCommand.focus` moves focus to an element that can take it: one with
 * a `tabindex`, or a natively focusable one, that is neither disabled, inert
 * nor hidden. The element that had focus gets `blur` and `focusout`, the
 * new one `focus` and `focusin`, with the payloads `BrowserHost` sends.
 * `HtmlCommand.blur` on the element with focus takes it away. An element
 * that leaves the tree, or can no longer take focus, loses it without an
 * event when its tree next commits, and doesn't get it back. The other
 * operations do nothing: `measure` returns an empty box, and
 * `requestSubmit` and `showPicker` return `false`.
 *
 * `HtmlPlay` uses the one provided, or makes its own when no `Html.Host`
 * is. Provide `layer` next to `TestHost.layer()` when mounting with
 * `TestHost.mount`, or to override an operation.
 *
 * **Example** (Following a focus Command)
 *
 * ```ts import.meta.vitest
 * import { Component } from "@effect/ui"
 * import { Html, HtmlCommand } from "@effect/ui/html"
 * import { TestHtmlHost } from "@effect/ui/html/testing"
 * import { TestHost } from "@effect/ui/testing"
 * import { Effect, Layer, Schema } from "effect"
 *
 * const Field = Html.ref("Field", "input")
 *
 * const Search = Html.component({
 *   name: "Search",
 *   model: Schema.Null,
 *   message: Schema.Literal("open")
 * }).make({
 *   init: () => null,
 *   update: ($) => $.run(HtmlCommand.focus(Field, () => Component.noop)),
 *   view: (h) =>
 *     h.div(
 *       h.button.on("click", "open").children("Search"),
 *       h.input.ref(Field).attr("aria-label", "Query")
 *     )
 * })
 *
 * Effect.gen(function*() {
 *   const root = yield* TestHost.mount(Search, {})
 *   yield* TestHost.settle
 *   root.send("open")
 *   yield* TestHost.settle
 *   const host = yield* TestHtmlHost.TestHtmlHost
 *   host.activeElement()?.tag // => "input"
 * }).pipe(
 *   Effect.provide(Layer.merge(TestHost.layer(), TestHtmlHost.layer())),
 *   Effect.scoped,
 *   Effect.runPromise
 * )
 * ```
 *
 * @stability experimental
 * @since 0.1.0
 */
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as play from "../../internal/play.ts"
import { onCommit } from "../../internal/testCommits.ts"
import type * as TestHost from "../../testing/TestHost.ts"
import * as Html from "../Html.ts"
import * as defaults from "../internal/defaults.ts"
import { noopHost } from "../internal/noopHost.ts"
import { ownEvents } from "../internal/ownEvents.ts"
import { controls } from "../internal/testFocus.ts"

type Operations = Context.Service.Shape<typeof Html.Host>

/**
 * The `TestHtmlHost` service: the fake's control.
 *
 * @stability experimental
 * @category services
 * @since 0.1.0
 */
export interface TestHtmlHost {
  /** The element with focus, or `undefined` when nothing has it. */
  readonly activeElement: () => TestHost.TestElement | undefined
}

/**
 * The `TestHtmlHost` service.
 *
 * @stability experimental
 * @category services
 * @since 0.1.0
 */
export const TestHtmlHost: Context.Service<TestHtmlHost, TestHtmlHost> = Context
  .Service<TestHtmlHost>("@effect/ui/html/testing/TestHtmlHost")

/**
 * The operations a test can replace: all but `focus` and `blur`, which
 * the fake tracks.
 *
 * @stability experimental
 * @category models
 * @since 0.1.0
 */
export type Overrides = Partial<Omit<Operations, "focus" | "blur">>

const canFocus = (node: TestHost.TestElement): boolean => {
  const path = play.ancestors(node)
  return path[path.length - 1]?.tag === "#root" && defaults.isFocusable(path)
}

/**
 * Sends `event` to `node`, or for one that bubbles to the innermost element
 * with a handler. Returns whether the handler produced a message, or
 * `undefined` when there is none.
 */
const send = (
  node: TestHost.TestElement,
  event: string,
  payload: (at: TestHost.TestElement) => object
): boolean | undefined => {
  const target = (ownEvents.has(event) ? [node] : play.ancestors(node)).find((
    at
  ) => Object.hasOwn(at.handlers, event))
  return target === undefined ? undefined : target.dispatch?.(
    event,
    target.handlers[event]!,
    payload(target)
  ) === true
}

const contains = (
  at: TestHost.TestElement,
  node: TestHost.TestElement | undefined
): boolean => node !== undefined && play.ancestors(node).includes(at)

/**
 * Makes a fake host and its control. `overrides` replaces the operations
 * a test wants to fake, such as `measure` or `scrollIntoView`.
 *
 * @stability experimental
 * @category constructors
 * @since 0.1.0
 */
export const make = (overrides?: Overrides): Operations & TestHtmlHost => {
  let active: TestHost.TestElement | undefined
  let offCommit: (() => void) | undefined
  let pointer = false
  const set = (to: TestHost.TestElement | undefined) => {
    offCommit?.()
    active = to
    // As a browser's rendering update does, every commit of its tree
    // drops focus from an element that left it or can no longer take it.
    offCommit = to === undefined
      ? undefined
      : onCommit.get(play.ancestors(to).at(-1)!)?.(activeElement)
  }
  const activeElement = () => {
    if (active !== undefined && !canFocus(active)) set(undefined)
    return active
  }
  const move = (to: TestHost.TestElement | undefined): boolean | undefined => {
    const from = activeElement()
    if (from === to || (to !== undefined && !canFocus(to))) return undefined
    set(to)
    let handled: boolean | undefined
    const fire = (
      node: TestHost.TestElement,
      event: string,
      payload: (at: TestHost.TestElement) => object
    ) => {
      const sent = send(node, event, payload)
      if (sent !== undefined) handled = sent || handled === true
    }
    if (from !== undefined) {
      fire(from, "blur", () => ({ disabled: false }))
      fire(from, "focusout", (at) => ({
        within: contains(at, to),
        disabled: false
      }))
    }
    if (to !== undefined) {
      // Chromium shows a focus ring on a field a click focused.
      const focusVisible = !pointer || defaults.isEditable(play.ancestors(to))
      fire(to, "focus", () => ({ focusVisible }))
      fire(to, "focusin", (at) => ({ within: contains(at, from) }))
    }
    return handled
  }
  const host: Operations & TestHtmlHost = {
    ...noopHost,
    focus: (element) => {
      move(element as unknown as TestHost.TestElement)
    },
    blur: (element) => {
      if (activeElement() === (element as unknown)) move(undefined)
    },
    ...overrides,
    activeElement
  }
  controls.set(host, {
    active: activeElement,
    input: (next) => {
      pointer = next
    },
    move
  })
  return host
}

/**
 * Provides a fake `Html.Host` with its control, `TestHtmlHost`.
 *
 * @stability experimental
 * @category layers
 * @since 0.1.0
 */
export const layer = (
  overrides?: Overrides
): Layer.Layer<TestHtmlHost | Html.Host> =>
  Layer.effectContext(Effect.sync(() => {
    const host = make(overrides)
    return Context.make(TestHtmlHost, host).pipe(Context.add(Html.Host, host))
  }))
