import { Component, Mount, type View } from "@effect/ui"
import type { Native } from "@effect/ui-native"
import { VirtualList } from "@effect/ui-native/kit"
import { Context, Effect } from "effect"
import { describe, expect, it } from "tstyche"

class Clock extends Context.Service<Clock, {}>()("Clock") {}

const NeedsClock = Mount.make(
  "NeedsClock",
  { args: {} },
  () => Clock.use(() => Effect.succeed(Component.noop))
)

declare const h: Native.H<never>

describe("VirtualList", () => {
  it("needs nothing provided, and keeps its items' requirements", () => {
    expect<Component.Headless.Requirements<typeof VirtualList>>().type.toBe<
      never
    >()
    const child = VirtualList(h, {
      props: { count: 1, itemSize: 48 },
      view: (list) =>
        list.list(h.scroll).children(
          list.item({ element: h.view.onMount(NeedsClock()), index: 0 })
        )
    })
    expect<View.Requirements<typeof child>>().type.toBe<Clock>()
  })
})
