import { Component, MessageLog, UiAtom, UiSchema } from "@effect/ui"
import { Locator, Story, TestHost } from "@effect/ui/testing"
import { assert, it } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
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
      for (const entries of [log, log.map(MessageLog.makeEncoder().encode)]) {
        const replay = Story.fromLog(Counter, entries, {
          path: "/App/Counter[a]"
        })
        assert.isUndefined(replay.divergence)
        assert.strictEqual(replay.model, 9)
      }
    }).pipe(
      Effect.scoped,
      Effect.provide(TestHost.layer()),
      Effect.provide(Layer.succeed(AtomRegistry.AtomRegistry, outer))
    )
    assert.deepStrictEqual([listeners(outer), listeners(inner)], [0, 0])
  }))

it.effect("a reader under a pending Layer reads the registry above until the Layer's own is ready", () =>
  Effect.gen(function*() {
    const outer = AtomRegistry.make({ initialValues: [[countAtom, 5]] })
    const inner = AtomRegistry.make({ initialValues: [[countAtom, 1]] })
    const ready = yield* Deferred.make<void>()
    const App = Component.provide(
      Component.define({
        name: "App",
        model: Schema.Null,
        message: Schema.Never
      }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) => Counter(h, { key: "b", props: { label: "b" } })
      }),
      Layer.effect(
        AtomRegistry.AtomRegistry,
        Effect.as(Deferred.await(ready), inner)
      )
    )
    yield* Effect.gen(function*() {
      const root = yield* TestHost.mount(App, {})
      assert.strictEqual(root.text(), "b:5:-1;")
      Locator.fire(root.get(Locator.text("b:5:-1;")), "click")
      yield* Deferred.succeed(ready, undefined)
      yield* TestHost.settle
      // The read moved to the Layer's registry, where the write went.
      assert.deepStrictEqual([outer.get(countAtom), inner.get(countAtom)], [
        5,
        6
      ])
      assert.strictEqual(root.text(), "b:6:6;")
      assert.deepStrictEqual([listeners(outer), listeners(inner)], [0, 1])
    }).pipe(
      Effect.scoped,
      Effect.provide(TestHost.layer()),
      Effect.provide(Layer.succeed(AtomRegistry.AtomRegistry, outer))
    )
  }))

it.effect("a reader that fails to bind shows its fallback and leaves no subscription", () =>
  Effect.gen(function*() {
    const boomAtom = Atom.make((): number => {
      throw new Error("boom")
    })
    const Boom = UiAtom.share(boomAtom, { name: "Boom" })
    // An Atom that throws as it's first read, and one followed by an owner that isn't there.
    const Throws = Component.define({
      name: "Throws",
      model: Schema.Null,
      message: Schema.Never,
      reads: { boom: Boom }
    }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) => h.el("p", String(h.reads.boom))
    })
    const Unowned = Component.define({
      name: "Unowned",
      model: Schema.Null,
      message: Schema.Never,
      reads: {
        count: Count,
        missing: Component.sharedKey({ name: "Missing", schema: Schema.Number })
      }
    }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) => h.el("p", String(h.reads.count))
    })
    const App = Component.define({
      name: "App",
      model: Schema.Null,
      message: Schema.Never
    }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) =>
        h.el("div", [
          Throws(h, { key: "t", fallback: () => h.el("p", "throws;") }),
          Unowned(h, { key: "u", fallback: () => h.el("p", "unowned;") })
        ])
    })
    const registry = AtomRegistry.make()
    yield* Effect.gen(function*() {
      const root = yield* TestHost.mount(App, {})
      assert.strictEqual(root.text(), "throws;unowned;")
      assert.strictEqual(listeners(registry), 0)
      assert.strictEqual(
        registry.getNodes().get(boomAtom)?.listeners.size ?? 0,
        0
      )
    }).pipe(
      Effect.scoped,
      Effect.provide(TestHost.layer()),
      Effect.provide(Layer.succeed(AtomRegistry.AtomRegistry, registry))
    ) as Effect.Effect<void> // Nothing owns Missing, which the types catch.
  }))

it.effect("a reader whose own keyed Layer changes registry reads and writes the new one", () =>
  Effect.gen(function*() {
    const registries = {
      a: AtomRegistry.make({ initialValues: [[countAtom, 1]] }),
      b: AtomRegistry.make({ initialValues: [[countAtom, 5]] })
    }
    const SwitchMessage = UiSchema.TaggedEnum({ Switched: {}, Clicked: {} })
    const Reader = Component.provide(
      Component.define({
        name: "Reader",
        model: Schema.Literals(["a", "b"]),
        message: SwitchMessage,
        reads: { count: Count }
      }).make({
        init: () => "a" as const,
        update: {
          Switched: () => "b" as const,
          Clicked: ($) => $.run(Count.set(99))
        },
        view: (h, at) =>
          h.el("div", [
            h.el("button").on("click", SwitchMessage.Switched()).children(
              "switch"
            ),
            h.el("button").on("click", SwitchMessage.Clicked()).children(
              `${at}:${h.reads.count}`
            )
          ])
      }),
      {
        key: (_, at) => at,
        layer: (at) => Layer.succeed(AtomRegistry.AtomRegistry, registries[at])
      }
    )
    yield* Effect.gen(function*() {
      const root = yield* TestHost.mount(Reader, {})
      assert.strictEqual(root.text(), "switcha:1")
      Locator.fire(root.get(Locator.text("switch")), "click")
      yield* TestHost.settle
      assert.strictEqual(root.text(), "switchb:5")
      Locator.fire(root.get(Locator.text("b:5")), "click")
      yield* TestHost.settle
      assert.strictEqual(root.text(), "switchb:99")
      assert.deepStrictEqual(
        [listeners(registries.a), listeners(registries.b)],
        [0, 1]
      )
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  }))
