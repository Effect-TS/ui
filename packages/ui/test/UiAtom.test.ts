import { Component, MessageLog, UiAtom, UiSchema } from "@effect/ui"
import { Locator, Story, TestHost } from "@effect/ui/testing"
import { assert, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Atom, AtomRegistry } from "effect/reactivity"

const countAtom = Atom.make(0).pipe(Atom.keepAlive)
const Count = UiAtom.share(countAtom, { name: "Count", schema: Schema.Number })

const Message = UiSchema.TaggedEnum({
  Clicked: {},
  Changed: { count: Schema.Number }
})

// Its Model is the last value `onChange` delivered.
const Counter = Component.define({
  name: "Counter",
  props: Schema.Struct({ label: Schema.String }),
  model: Schema.Number,
  message: Message,
  reads: {
    count: {
      owner: Count,
      onChange: (count) => Message.Changed({ count })
    }
  }
}).make({
  init: () => -1,
  update: {
    Clicked: ($) => $.run(Count.set($.reads.count + 1)),
    Changed: (_, { count }) => count
  },
  view: (h, seen) =>
    h.el("button").on("click", Message.Clicked()).children(
      `${h.props.label}:${h.reads.count}:${seen};`
    )
})

const listeners = (registry: AtomRegistry.AtomRegistry) =>
  registry.getNodes().get(countAtom)?.listeners.size ?? 0

it.effect("an Atom shared with UiAtom.share is read and written in the reader's registry", () =>
  Effect.gen(function*() {
    const outer = AtomRegistry.make({ initialValues: [[countAtom, 5]] })
    const inner = AtomRegistry.make({ initialValues: [[countAtom, 1]] })
    const Inner = Component.provide(
      Component.define({
        name: "Inner",
        model: Schema.Null,
        message: Schema.Never
      }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) => Counter(h, { key: "b", props: { label: "b" } })
      }),
      Layer.succeed(AtomRegistry.AtomRegistry, inner)
    )
    const App = Component.define({
      name: "App",
      model: Schema.Null,
      message: Schema.Never
    }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) =>
        h.el("div", [
          Counter(h, { key: "a", props: { label: "a" } }),
          Inner(h, { key: "inner" })
        ])
    })
    yield* Effect.gen(function*() {
      const root = yield* TestHost.mount(App, {})
      assert.strictEqual(root.text(), "a:5:-1;b:1:-1;")

      Locator.fire(root.get(Locator.text("b:1:-1;")), "click")
      yield* TestHost.settle
      assert.strictEqual(inner.get(countAtom), 2)
      assert.strictEqual(outer.get(countAtom), 5)
      assert.strictEqual(root.text(), "a:5:-1;b:2:2;")

      outer.set(countAtom, 9)
      yield* TestHost.settle
      assert.strictEqual(root.text(), "a:9:9;b:2:2;")
      assert.deepStrictEqual([listeners(outer), listeners(inner)], [1, 1])

      // Each reader's `Update` records the value it read, so a replay needs no registry.
      const log = root.log()
      for (
        const [path, model] of [["/App/Counter[a]", 9], [
          "/App/Inner[inner]/Counter[b]",
          2
        ]] as const
      ) {
        for (const entries of [log, log.map(MessageLog.makeEncoder().encode)]) {
          const replay = Story.fromLog(Counter, entries, { path })
          assert.isUndefined(replay.divergence)
          assert.strictEqual(replay.model, model)
        }
      }
    }).pipe(
      Effect.scoped,
      Effect.provide(TestHost.layer()),
      Effect.provide(Layer.succeed(AtomRegistry.AtomRegistry, outer))
    )
    assert.deepStrictEqual([listeners(outer), listeners(inner)], [0, 0])
  }))
