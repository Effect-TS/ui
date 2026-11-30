import { OpenTui, OpenTuiHost } from "@effect/ui-opentui"
import { OpenTuiPlay, OpenTuiTest } from "@effect/ui-opentui/testing"
import { Effect, type Layer, Schema } from "effect"
import { describe, expect, it } from "tstyche"

const Empty = OpenTui.component({
  name: "Empty",
  model: Schema.String,
  message: Schema.Never
}).make({
  init: () => "",
  update: ($) => $.model,
  view: (h) => h.text("empty")
})

interface Config {
  readonly _: unique symbol
}
const config = Effect.succeed({}) as Effect.Effect<{}, never, Config>
const failing = Effect.fail("bad")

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
  it("OpenTuiHost", () => {
    expect(OpenTuiHost.mountEffect).type.not.toBeCallableWith(Empty, failing)
    expect(needs(OpenTuiHost.mountEffect(Empty, {}))).type.toBe<never>()
    expect(needs(OpenTuiHost.mountEffect(Empty, config))).type.toBe<Config>()
    expect(OpenTuiHost.mount).type.not.toBeCallableWith(Empty, failing)
    expect(needs(OpenTuiHost.mount(Empty, {}))).type.toBe<never>()
    expect(needs(OpenTuiHost.mount(Empty, config))).type.toBe<Config>()
    expect(OpenTuiHost.run).type.not.toBeCallableWith(Empty, failing)
    expect(needs(OpenTuiHost.run(Empty, {}))).type.toBe<never>()
    expect(needs(OpenTuiHost.run(Empty, config))).type.toBe<Config>()
  })

  it("OpenTuiTest and OpenTuiPlay", () => {
    expect(OpenTuiTest.mount).type.not.toBeCallableWith(Empty, failing)
    expect(needs(OpenTuiTest.mount(Empty, {}))).type.toBe<never>()
    expect(needs(OpenTuiTest.mount(Empty, config))).type.toBe<Config>()
    expect(OpenTuiPlay.make).type.not.toBeCallableWith(Empty, failing)
    expect(needs(OpenTuiPlay.make(Empty, {}))).type.toBe<never>()
    expect(needs(OpenTuiPlay.make(Empty, config))).type.toBe<Config>()
  })
})
