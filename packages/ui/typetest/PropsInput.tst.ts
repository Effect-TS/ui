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

const withProps = <P>(props: Schema.Codec<P, any>) =>
  Html.component({
    name: "WithProps",
    props,
    model: Schema.String,
    message: Schema.Never
  }).make({
    init: () => "",
    update: ($) => $.model,
    view: (h) => h.p("props")
  })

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

describe("props of other shapes", () => {
  it("nullable props take null and undefined plainly", () => {
    const Nullable = withProps(Schema.NullOr(Schema.String))
    expect(Play.make(Nullable, null)).type.not.toRaiseError()
    expect(TestHost.mount(Nullable, "text")).type.not.toRaiseError()
    expect(Play.make).type.not.toBeCallableWith(Nullable, undefined)
    expect(Play.make).type.not.toBeCallableWith(Nullable, failing)
    const Optional = withProps(Schema.UndefinedOr(Schema.Number))
    expect(Play.make(Optional, undefined)).type.not.toRaiseError()
  })

  it("{} props take any value but a nullish one or a failing Effect", () => {
    const NonNullish = withProps(
      Schema.declare<{}>((value): value is {} => value != null)
    )
    expect(Play.make(NonNullish, "text")).type.not.toRaiseError()
    expect(Play.make(NonNullish, { a: 1 })).type.not.toRaiseError()
    expect(Play.make).type.not.toBeCallableWith(NonNullish, null)
    expect(Play.make).type.not.toBeCallableWith(NonNullish, failing)
  })

  it("object props take any object but a failing Effect", () => {
    const ObjectProps = withProps(Schema.ObjectKeyword)
    expect(Play.make(ObjectProps, { a: 1 })).type.not.toRaiseError()
    expect(TestHost.mount(ObjectProps, [1])).type.not.toRaiseError()
    expect(Play.make).type.not.toBeCallableWith(ObjectProps, failing)
    expect(Play.make).type.not.toBeCallableWith(ObjectProps, 1)
    const NullableStruct = withProps(
      Schema.NullOr(Schema.Struct({ a: Schema.Number }))
    )
    expect(Play.make(NullableStruct, null)).type.not.toRaiseError()
    expect(Play.make).type.not.toBeCallableWith(NullableStruct, { a: 1, b: 2 })
    expect(Play.make).type.not.toBeCallableWith(NullableStruct, failing)
  })

  it("any or unknown props take any value but a failing Effect", () => {
    const AnyProps = withProps(Schema.Any)
    expect(Play.make(AnyProps, { a: 1 })).type.not.toRaiseError()
    expect(Play.make(AnyProps, [1])).type.not.toRaiseError()
    expect(Play.make(AnyProps, 1)).type.not.toRaiseError()
    expect(Play.make(AnyProps, null)).type.not.toRaiseError()
    expect(needs(Play.make(AnyProps, config))).type.toBe<Config>()
    expect(Play.make).type.not.toBeCallableWith(AnyProps, failing)
    const pad = { module: "Pad", caller: Play.custom, steps: () => ({}) }
    expect(Play.custom).type.not.toBeCallableWith({
      ...pad,
      start: { component: AnyProps, props: failing }
    })
    expect(Play.custom).type.toBeCallableWith({
      ...pad,
      start: { component: AnyProps, props: { a: 1 } }
    })
    const UnknownProps = withProps(Schema.Unknown)
    expect(TestHost.mount(UnknownProps, "text")).type.not.toRaiseError()
    expect(TestHost.mount).type.not.toBeCallableWith(UnknownProps, failing)
  })
})
