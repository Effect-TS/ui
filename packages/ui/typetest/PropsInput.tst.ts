import { Renderer } from "@effect/ui"
import { BrowserHost, Html, HtmlServer } from "@effect/ui/html"
import { HtmlPlay, Ssr } from "@effect/ui/html/testing"
import { Play, TestHost } from "@effect/ui/testing"
import { Effect, type Layer, Schema } from "effect"
import { describe, expect, it } from "tstyche"

const Empty = Html.component({
  name: "Empty",
  model: Schema.String,
  message: Schema.Never
}).make({
  init: () => "",
  update: ($) => $.model,
  view: (h) => h.p("empty")
})

interface Config {
  readonly _: unique symbol
}
const config = Effect.succeed({}) as Effect.Effect<{}, never, Config>
const failing = Effect.fail("bad")
declare const container: globalThis.Element

/** Whether a mount needs `Config`, which only the props Effect adds. */
declare const needs: <A>(
  mounted: A
) => Extract<
  A extends Layer.Layer<never, any, infer R> ? R
    : A extends Effect.Effect<any, any, infer R> ? R
    : never,
  Config
>

// An Effect is an object, so it must not pass as a component's `{}` props.
describe("a component with no props takes plain props or an infallible Effect", () => {
  it("Renderer", () => {
    expect(Renderer.mount).type.not.toBeCallableWith(Empty, failing, null)
    expect(needs(Renderer.mount(Empty, {}, null))).type.toBe<never>()
    expect(needs(Renderer.mount(Empty, config, null))).type.toBe<Config>()
    expect(Renderer.prerender).type.not.toBeCallableWith(Empty, failing)
    expect(needs(Renderer.prerender(Empty, {}))).type.toBe<never>()
    expect(needs(Renderer.prerender(Empty, config))).type.toBe<Config>()
  })

  it("TestHost and Play", () => {
    expect(TestHost.mount).type.not.toBeCallableWith(Empty, failing)
    expect(needs(TestHost.mount(Empty, {}))).type.toBe<never>()
    expect(needs(TestHost.mount(Empty, config))).type.toBe<Config>()
    expect(Play.make).type.not.toBeCallableWith(Empty, failing)
    expect(needs(Play.make(Empty, {}))).type.toBe<never>()
    expect(needs(Play.make(Empty, config))).type.toBe<Config>()
  })

  it("BrowserHost and HtmlServer", () => {
    expect(BrowserHost.mount).type.not.toBeCallableWith(
      Empty,
      failing,
      container
    )
    expect(needs(BrowserHost.mount(Empty, {}, container))).type.toBe<never>()
    expect(needs(BrowserHost.mount(Empty, config, container))).type.toBe<
      Config
    >()
    expect(BrowserHost.mountEffect).type.not.toBeCallableWith(
      Empty,
      failing,
      container
    )
    expect(needs(BrowserHost.mountEffect(Empty, {}, container))).type.toBe<
      never
    >()
    expect(needs(BrowserHost.mountEffect(Empty, config, container))).type
      .toBe<Config>()
    expect(HtmlServer.renderToHtml).type.not.toBeCallableWith(Empty, failing)
    expect(needs(HtmlServer.renderToHtml(Empty, {}))).type.toBe<never>()
    expect(needs(HtmlServer.renderToHtml(Empty, config))).type.toBe<Config>()
  })

  it("HtmlPlay and Ssr", () => {
    expect(HtmlPlay.make).type.not.toBeCallableWith(Empty, failing)
    expect(needs(HtmlPlay.make(Empty, {}))).type.toBe<never>()
    expect(needs(HtmlPlay.make(Empty, config))).type.toBe<Config>()
    expect(Ssr.ssr).type.not.toBeCallableWith(Empty, failing)
    expect(needs(Ssr.ssr(Empty, {}))).type.toBe<never>()
    expect(needs(Ssr.ssr(Empty, config))).type.toBe<Config>()
  })
})
