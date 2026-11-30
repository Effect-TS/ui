import { Native, NativeApp } from "@effect/ui-native"
import { Effect, type Layer, Schema } from "effect"
import { describe, expect, it } from "tstyche"

const Empty = Native.component({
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
  it("NativeApp", () => {
    expect(NativeApp.mountEffect).type.not.toBeCallableWith(Empty, failing)
    expect(needs(NativeApp.mountEffect(Empty, {}))).type.toBe<never>()
    expect(needs(NativeApp.mountEffect(Empty, config))).type.toBe<Config>()
    expect(NativeApp.mount).type.not.toBeCallableWith(Empty, failing)
    expect(needs(NativeApp.mount(Empty, {}))).type.toBe<never>()
    expect(needs(NativeApp.mount(Empty, config))).type.toBe<Config>()
  })
})
