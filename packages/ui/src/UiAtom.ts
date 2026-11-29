/**
 * Shares effect's Atoms with components, as owners of shared state.
 *
 * `share` turns an Atom into a `SharedKey`. A component lists it in `reads`
 * like any other owner, and reads the Atom's current value as `h.reads`,
 * `p.reads` and `$.reads`: from the first render, re-rendering when it
 * changes, with `onChange` for a message. `set` and `refresh` write it with a
 * silent Command. The value comes from the `AtomRegistry` the reader is
 * given, which reading or writing requires. The Atom stays mounted in that
 * registry while a reader is.
 *
 * **Example** (A counter whose count is an Atom)
 *
 * ```ts import.meta.vitest
 * import { Component, UiAtom, UiSchema } from "@effect/ui"
 * import { Schema } from "effect"
 * import { Atom } from "effect/reactivity"
 *
 * const countAtom = Atom.make(0).pipe(Atom.keepAlive)
 * const Count = UiAtom.share(countAtom, { name: "Count", schema: Schema.Number })
 *
 * const Message = UiSchema.TaggedEnum({ ClickedIncrement: {} })
 *
 * // Requires `AtomRegistry`: provide `AtomRegistry.layer`, or one registry the app shares.
 * const Counter = Component.define({
 *   name: "Counter",
 *   model: Schema.Null,
 *   message: Message,
 *   reads: { count: Count }
 * }).make({
 *   init: () => null,
 *   update: ($) => $.run(Count.set($.reads.count + 1)),
 *   view: (h) =>
 *     h.el("button").on("click", Message.ClickedIncrement()).children(`count: ${h.reads.count}`)
 * })
 * ```
 *
 * @stability experimental
 * @since 0.1.0
 */
import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Atom from "effect/reactivity/Atom"
import * as AtomRegistry from "effect/reactivity/AtomRegistry"
import * as Schema from "effect/Schema"
import * as Command from "./Command.ts"
import type * as Component from "./Component.ts"
import { follow } from "./internal/fork.ts"
import * as Kernel from "./internal/kernel.ts"
import { noop } from "./internal/noop.ts"
import * as sharedRun from "./internal/sharedRun.ts"

/**
 * A silent Command that writes an Atom in the issuing component's
 * `AtomRegistry`.
 *
 * @stability experimental
 * @category models
 * @since 0.1.0
 */
export type Write = Command.Issued<
  Component.Noop,
  AtomRegistry.AtomRegistry,
  Component.Noop,
  "Effect"
>

/**
 * An Atom shared with `share`: the `SharedKey` a reader lists in `reads`,
 * which requires `AtomRegistry` rather than an owner above.
 *
 * @stability experimental
 * @category models
 * @since 0.1.0
 */
export interface Shared<in out Name extends string, in out A>
  extends
    Component.SharedKey<
      Name,
      A,
      never,
      never,
      AtomRegistry.AtomRegistry
    >
{
  readonly atom: Atom.Atom<A>
  /** Refreshes the Atom, as `AtomRegistry.refresh` does. The Command is `${name}.refresh`. */
  refresh(): Write
}

/**
 * A writable Atom shared with `share`, which `set` writes.
 *
 * @stability experimental
 * @category models
 * @since 0.1.0
 */
export interface Writable<in out Name extends string, in out R, in out W>
  extends Shared<Name, R>
{
  readonly atom: Atom.Writable<R, W>
  /** Writes `value` to the Atom, as `AtomRegistry.set` does. The Command is `${name}.set`. */
  set(value: W): Write
}

/**
 * Shares an Atom with the components that list it in `reads`.
 *
 * **Details**
 *
 * `name` names the owner in the log, in `Story`'s `shared` step and in
 * the Commands: `${name}.set` and `${name}.refresh`, each logged with its
 * args and silent. On the Wire, `schema` encodes the value in a reader's
 * `Update`. Without one, and always for the `set` args, since an Atom can
 * take a different type from the one it reads, values are encoded as
 * `MessageLog.structural` does.
 *
 * Sharing doesn't place the Atom in the tree: there is no owner above the
 * reader. A reader takes the value from the `AtomRegistry` in its own
 * services, and `set` writes the registry of the component that issued it,
 * so two subtrees given different registries keep apart. While a Layer above
 * the reader is still building, the reader reads through the services above
 * that Layer, and moves to the Layer's registry once it is ready, as a
 * kept-alive reader drawn under another owner does: re-rendered, with no
 * `onChange`. So does a reader whose own keyed Layer is replaced. A Command it
 * issues meanwhile waits for the Layer, with args computed from the value it
 * read. A reader fails when no ready Layer provides a registry, or when the
 * Atom throws as it's first read. The Atom is mounted in the registry from the
 * first reader until the last one unmounts, so an Atom without
 * `Atom.keepAlive` or an idle TTL resets then.
 *
 * In a `Story` or `Scene`, give a reader the value with `.shared(Key, value)`.
 *
 * @stability experimental
 * @category constructors
 * @since 0.1.0
 */
export const share: {
  <const Name extends string, R, W>(
    atom: Atom.Writable<R, W>,
    options: {
      readonly name: Name
      readonly schema?: Schema.Codec<R, any> | undefined
    }
  ): Writable<Name, R, W>
  <const Name extends string, A>(
    atom: Atom.Atom<A>,
    options: {
      readonly name: Name
      readonly schema?: Schema.Codec<A, any> | undefined
    }
  ): Shared<Name, A>
} = (
  atom: Atom.Atom<any>,
  options: {
    readonly name: string
    readonly schema?: Schema.Codec<any, any> | undefined
  }
): any => {
  const name = options.name
  const write = (
    command: string,
    args: Schema.Struct.Fields,
    f: (registry: AtomRegistry.AtomRegistry, args: any) => void
  ) =>
    Command.make(command, { args }, (args) =>
      Effect.map(
        AtomRegistry.AtomRegistry,
        (registry) => (f(registry, args), noop)
      ) as any)
  const Refresh = write(
    name + ".refresh",
    {},
    (registry) => registry.refresh(atom)
  )
  const owners = new WeakMap<
    Kernel.Tree,
    WeakMap<AtomRegistry.AtomRegistry, Kernel.Instance>
  >()
  const ownerIn = (
    tree: Kernel.Tree,
    registry: AtomRegistry.AtomRegistry
  ): Kernel.Instance => {
    const owning: sharedRun.Owning = {
      value: undefined,
      readers: new Readers(() => {
        owning.value = registry.get(atom)
        return registry.subscribe(
          atom,
          () => follow(tree)(() => sharedRun.sync(owner, undefined, undefined))
        )
      }),
      seq: undefined,
      round: false,
      collected: undefined,
      held: false
    }
    // Enough of an instance for the shared-state runtime: an owner with no reads, sharing the Atom's value.
    const owner = {
      tree,
      path: name,
      closed: false,
      owning,
      component: {
        definition: { name, shares: () => registry.get(atom) }
      }
    } as unknown as Kernel.Instance
    return owner
  }
  const key: Component.SharedKey.Any & Record<string, unknown> = {
    name,
    sharesSchema: options.schema,
    receives: Schema.Never,
    atom,
    refresh: () => Refresh.make(),
    "~owner": (reader) => {
      // The services the reader's Commands run with. Until a Layer above it is ready, it reads through the
      // ones above that, and again once the Layer is ready, or once its own keyed Layer is replaced.
      if (!swapping.has(reader)) {
        swapping.add(reader)
        ;(reader.swaps ??= []).push(() =>
          reader.env.waiting.push(() => sharedRun.rebind(reader))
        )
      }
      let env = reader.env
      let pending = false
      while (env.ctx === undefined) {
        if (env.cause === undefined && !pending) {
          pending = true
          env.waiting.push(() => sharedRun.rebind(reader))
        }
        env = env.parent!
      }
      const registry = Context.getOrUndefined(
        env.ctx,
        AtomRegistry.AtomRegistry
      )
      if (registry === undefined) {
        return failed(
          reader,
          new Error(
            reader.path + " reads " + name +
              ", and no AtomRegistry is provided above it" +
              (pending ? " by a Layer that is ready" : "")
          )
        )
      }
      let byRegistry = owners.get(reader.tree)
      if (byRegistry === undefined) {
        owners.set(reader.tree, byRegistry = new WeakMap())
      }
      let owner = byRegistry.get(registry)
      if (owner === undefined) {
        byRegistry.set(registry, owner = ownerIn(reader.tree, registry))
      }
      // The first reader opens the subscription, and fails if the Atom throws as it's read.
      const readers = (owner.owning as sharedRun.Owning).readers as Readers
      if (readers.close === undefined) {
        try {
          readers.close = readers.open()
        } catch (error) {
          return failed(reader, error)
        }
      }
      return owner
    }
  }
  if (Atom.isWritable(atom)) {
    // Its args are logged structurally: `schema` encodes what the Atom reads, which it may not take.
    const SetAtom = write(
      name + ".set",
      { value: Schema.Any },
      (registry, { value }) => registry.set(atom, value)
    )
    key.set = (value: unknown) => SetAtom.make({ value })
  }
  return key
}

const failed = (reader: Kernel.Instance, error: unknown): undefined => {
  Kernel.fail(reader, "shared", Cause.die(error))
  return undefined
}

// Readers that rebind when their own keyed Layer is replaced.
const swapping = new WeakSet<Kernel.Instance>()

// An owner's readers. The first one opens the Atom's subscription, in `~owner`, and the last one to leave closes it.
class Readers extends Set<Kernel.Instance> {
  readonly open: () => () => void
  close: (() => void) | undefined
  constructor(open: () => () => void) {
    super()
    this.open = open
  }
  override delete(reader: Kernel.Instance): boolean {
    const had = super.delete(reader)
    if (had && this.size === 0) {
      this.close!()
      this.close = undefined
    }
    return had
  }
}
