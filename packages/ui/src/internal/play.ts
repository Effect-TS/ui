/** @internal */
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import type * as Scope from "effect/Scope"
import * as Mount from "../Mount.ts"
import * as Locator from "../testing/Locator.ts"
import type { StepError } from "../testing/Play.ts"
import * as TestHost from "../testing/TestHost.ts"
import * as caseRun from "./caseRun.ts"
import { noop } from "./noop.ts"
import * as scene from "./scene.ts"
import { atSite, callSite } from "./steps.ts"
import * as engine from "./story.ts"

/** @internal */
export interface PlannedEvent {
  readonly node: TestHost.TestNode
  readonly description: string
  readonly event: string
  readonly payload: () => unknown
  readonly edit?: (() => void) | undefined
}

/** @internal */
export const ancestors = (
  node: TestHost.TestNode
): ReadonlyArray<TestHost.TestElement> => {
  const out: Array<TestHost.TestElement> = []
  for (
    let at = node._tag === "Element" ? node : node.parent;
    at !== undefined;
    at = at.parent
  ) out.push(at)
  return out
}

/** @internal */
export class PlayCursor {
  private interaction: "handled" | "ignored" | undefined
  private ignored: string | undefined
  readonly module: string
  readonly root: TestHost.TestRoot<any, any, any>
  readonly settle: Effect.Effect<void, StepError>

  private readonly testHost: TestHost.TestHost

  constructor(
    module: string,
    root: TestHost.TestRoot<any, any, any>,
    testHost: TestHost.TestHost
  ) {
    this.module = module
    this.root = root
    this.testHost = testHost
    this.settle = Effect.provideService(
      TestHost.settle,
      TestHost.TestHost,
      testHost
    )
  }

  protected bubbles(_event: string): boolean {
    return true
  }

  private handlerOn(
    node: TestHost.TestNode,
    event: string
  ): TestHost.TestElement | undefined {
    const path = ancestors(node)
    return (this.bubbles(event) ? path : path.slice(0, 1)).find((at) =>
      Object.hasOwn(at.handlers, event)
    )
  }

  protected name(step: string): string {
    return `${this.module}.${step}`
  }

  private listed(): Locator.Node {
    return { children: this.root.container.children }
  }

  protected findOne(
    locator: Locator.Locator,
    step: string
  ): TestHost.TestElement {
    return engine.findOne(
      { all: this.root.all, root: this.listed() },
      locator,
      this.name(step)
    ) as TestHost.TestElement
  }

  protected interact(
    step: string,
    plan: () => ReadonlyArray<PlannedEvent>
  ): Effect.Effect<void, StepError> {
    const site = callSite(this[step as keyof this] as Function)
    return Effect.gen({ self: this }, function*() {
      yield* this.settle
      yield* Effect.sync(() => atSite(site, () => this.run(step, plan)))
      yield* this.settle
    })
  }

  protected checkReady(name: string): void {
    if (this.ignored !== undefined) {
      throw new Error(
        `${name}: the ${this.ignored} before it produced no message: acknowledge it with expectIgnored()`
      )
    }
  }

  protected dispatchEvent(
    node: TestHost.TestNode,
    event: string,
    payload: () => unknown
  ):
    | {
      readonly handled: boolean
      readonly prevented: boolean
      /** The element a `pointerdown` captured on. */
      readonly captured: TestHost.TestElement | undefined
    }
    | undefined
  {
    const target = this.handlerOn(node, event)
    if (target === undefined) return undefined
    let prevented = event === "submit" ||
      target.eventOptions[event]?.preventDefault === "always"
    let captured: TestHost.TestElement | undefined
    const handled = target.dispatch!(
      event,
      target.handlers[event]!,
      payload(),
      (
        options: {
          readonly preventDefault?: unknown
          readonly capturePointer?: unknown
        }
      ) => {
        if (options.preventDefault === true) prevented = true
        if (options.capturePointer === true && event === "pointerdown") {
          captured = target
        }
      }
    )
    return { handled, prevented, captured }
  }

  protected recordInteraction(step: string, handled: boolean): void {
    this.interaction = handled ? "handled" : "ignored"
    this.ignored = handled ? undefined : step
  }

  private run(
    step: string,
    plan: () => ReadonlyArray<PlannedEvent>
  ): void {
    const name = this.name(step)
    this.checkReady(name)
    let reached = false
    let handled = false
    const events = plan()
    for (const { edit, event, node, payload } of events) {
      edit?.()
      const fired = this.dispatchEvent(node, event, payload)
      if (fired === undefined) continue
      reached = true
      handled ||= fired.handled
    }
    if (!reached) {
      throw new Error(
        `${name}: nothing handles "${events[0]?.event}" at ${
          events[0]?.description
        }`
      )
    }
    this.recordInteraction(step, handled)
  }

  protected one<P>(
    step: string,
    locator: Locator.Locator,
    event: string,
    payload: (node: TestHost.TestElement) => P,
    edit?: (node: TestHost.TestElement, payload: P) => void
  ): Effect.Effect<void, StepError> {
    return this.interact(step, () => {
      const node = this.findOne(locator, step)
      const value = payload(node)
      return [{
        node,
        description: locator.description,
        event,
        payload: () => value,
        edit: edit === undefined ? undefined : () => edit(node, value)
      }]
    })
  }

  click(target: string | Locator.Locator): Effect.Effect<void, StepError> {
    return this.one(
      "click",
      typeof target === "string" ? Locator.text(target) : target,
      "click",
      () => scene.pointer
    )
  }
  fire(
    locator: Locator.Locator,
    event: string,
    payload: unknown = {}
  ): Effect.Effect<void, StepError> {
    return this.one("fire", locator, event, () => payload)
  }

  /** The one live mount in the tree matching `target`, and on `element` when given. */
  private findMount(
    target: Mount.Definition.Any | Mount.Any,
    element: TestHost.TestElement | undefined,
    step: string
  ): TestHost.TestMount {
    const live = this.testHost.host.mounts().filter((mount) =>
      ancestors(mount.node).includes(this.root.container)
    )
    const found = live.filter((mount) =>
      (element === undefined || mount.node === element) &&
      (Mount.isDefinition(target)
        ? mount.mount.name === target.name
        : Mount.sameArgs(mount.mount, target))
    )
    if (found.length === 1) return found[0]!
    const wanted = (Mount.isDefinition(target)
      ? target.name
      : engine.describeMount(target as never)) +
      (element === undefined ? "" : ` on <${element.tag}>`)
    const list = live.length === 0 ?
      " nothing" :
      live.map((mount) =>
        `\n  - ${
          engine.describeMount(mount.mount as never)
        } at ${mount.path} on <${(mount.node as TestHost.TestElement).tag}>`
      ).join("")
    throw new Error(
      `${this.name(step)}: ${
        found.length === 0
          ? "no live mount matches"
          : `${found.length} live mounts match`
      } ${wanted}; mounts:${list}`
    )
  }

  mounted(...args: ReadonlyArray<unknown>): Effect.Effect<void, StepError> {
    const site = callSite(this.mounted)
    const targeted = Mount.isDefinition(args[0]) || Mount.isMount(args[0])
    const locator = targeted ? undefined : args[0] as Locator.Locator
    const [target, ...result] = targeted ? args : args.slice(1)
    return Effect.gen({ self: this }, function*() {
      yield* this.settle
      yield* Effect.sync(() =>
        atSite(site, () => {
          this.checkReady(this.name("mounted"))
          const element = locator && this.findOne(locator, "mounted")
          this.findMount(target as Mount.Any, element, "mounted").answer(
            result.length === 0 ? noop : result[0]
          )
        })
      )
      yield* this.settle
    })
  }

  expectMount(mount: Mount.Any): Effect.Effect<void, StepError> {
    const site = callSite(this.expectMount)
    return Effect.andThen(
      this.settle,
      Effect.sync(() =>
        atSite(site, () => {
          this.findMount(mount, undefined, "expectMount")
        })
      )
    )
  }

  expect(locator: Locator.Locator): object {
    return this.expectation(locator, scene.matchers)
  }
  protected expectation(
    locator: Locator.Locator,
    matchers: {
      readonly [name: string]: (...args: Array<any>) => scene.Matcher
    }
  ): object {
    return scene.makeExpectation(
      this.name("expect"),
      locator,
      matchers,
      (check, method) => {
        const site = callSite(method)
        return Effect.andThen(
          this.settle,
          Effect.sync(() =>
            atSite(
              site,
              () =>
                check(
                  this.root.all(locator),
                  this.root.container,
                  this.listed()
                )
            )
          )
        )
      }
    )
  }

  expectIgnored(): Effect.Effect<void> {
    const site = callSite(this.expectIgnored)
    return Effect.sync(() =>
      atSite(site, () => {
        if (this.interaction !== "ignored") {
          throw new Error(
            `${this.name("expectIgnored")}: ${
              this.interaction === undefined
                ? "no interaction has run"
                : "the last interaction produced a message"
            }`
          )
        }
        this.ignored = undefined
      })
    )
  }

  finish(site: Error): Effect.Effect<void> {
    return Effect.andThen(
      Effect.orDie(this.settle),
      Effect.sync(() =>
        atSite(site, () => {
          if (this.ignored !== undefined) {
            throw new Error(
              `${
                this.name("make")
              }: the last ${this.ignored} produced no message: acknowledge it with expectIgnored()`
            )
          }
        })
      )
    )
  }
}

/** @internal */
export const begin = <S extends PlayCursor>(
  Ctor: new(
    module: string,
    root: TestHost.TestRoot<any, any, any>,
    testHost: TestHost.TestHost
  ) => S,
  module: string,
  make: Function,
  c: caseRun.Start
): Effect.Effect<S, StepError, TestHost.TestHost | Scope.Scope> => {
  const site = callSite(make)
  return Effect.gen(function*() {
    const testHost = yield* TestHost.TestHost
    const root = yield* caseRun.mount(
      c,
      TestHost.mount(c.component, c.props, { hot: caseRun.session(c) } as {})
    )
    const play = new Ctor(module, root, testHost)
    yield* play.settle
    yield* Effect.addFinalizer((exit) =>
      Exit.isSuccess(exit) ? play.finish(site) : Effect.void
    )
    return play
  }) as any
}
