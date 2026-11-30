import { Route, Router, RouterStack } from "@effect/ui"
import { Effect, Schema } from "effect"
import { assert, describe, it } from "vitest"

const AppRoute = Route.union({
  Home: Route.make("/"),
  Person: Route.make("/people/:id", { params: { id: Schema.Number } })
})

describe("RouterStack.follow", () => {
  it("keeps the top entry's id for a route on the same page, and never reuses an id", () => {
    const person = (id: number) => AppRoute.Person({ params: { id } })
    const ids = (stack: RouterStack.Stack<typeof AppRoute.Type>) =>
      stack.map((entry) => entry.id)
    let stack: RouterStack.Stack<typeof AppRoute.Type> = [
      { id: 0, route: AppRoute.Home() },
      { id: 1, route: person(1) }
    ]
    stack = RouterStack.follow(AppRoute, stack, {
      index: 1,
      id: 2,
      route: person(2)
    })
    assert.deepStrictEqual(ids(stack), [0, 2])
    stack = RouterStack.follow(AppRoute, stack, {
      index: 1,
      id: 3,
      route: person(2)
    })
    assert.deepStrictEqual(ids(stack), [0, 2])
    // A new entry's id is never one the stack holds.
    stack = RouterStack.follow(AppRoute, stack, {
      index: 2,
      id: 2,
      route: person(2)
    })
    assert.deepStrictEqual(ids(stack), [0, 2, 3])
  })
})

describe("RouterStack.layer", () => {
  it("gives each build its own history", async () => {
    const layer = RouterStack.layer({ routes: AppRoute })
    const visit = Effect.gen(function*() {
      const router = yield* Router.Router
      const start = router.location().route
      yield* router.push(AppRoute.Person({ params: { id: 1 } }))
      return start
    }).pipe(Effect.provide(layer), Effect.scoped)
    assert.deepStrictEqual(await Effect.runPromise(visit), AppRoute.Home())
    assert.deepStrictEqual(await Effect.runPromise(visit), AppRoute.Home())
  })
})
