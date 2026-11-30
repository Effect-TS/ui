import * as Animation from "@effect/ui-native/kit/Animation"
import {
  VirtualList,
  type VirtualListEvents,
  type VirtualListProps
} from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import type * as NativeHost from "@effect/ui-native/NativeHost"
import * as Renderer from "@effect/ui/Renderer"
import * as UiSchema from "@effect/ui/UiSchema"
import * as Virtualizer from "@effect/ui/Virtualizer"
import { identity } from "effect/Function"
import * as Schema from "effect/Schema"
import { assert, describe, it } from "vitest"
import * as FakeAnimated from "../utils/FakeAnimated.ts"
import * as FakeFabric from "../utils/FakeFabric.ts"

const Message = UiSchema.TaggedEnum({ Set: { props: Schema.Unknown } })

const setup = async (initial: VirtualListProps) => {
  const Screen = Native.component({
    name: "Screen",
    model: Schema.Struct({ props: Schema.Unknown }),
    message: Message
  }).make({
    init: () => ({ props: initial }),
    update: { Set: ($, { props }) => $.set({ props }) },
    view: (h, model) =>
      VirtualList(h, {
        props: model.props as VirtualListProps,
        onEmit: {
          Scrolled: (event) => {
            events.push(event)
            return undefined
          }
        },
        view: (list) =>
          list.list(h.scroll.style({ flex: 1 })).children(
            h.text.children("header"),
            list.items.map((index) =>
              list.item({ element: h.view.key("row" + index), index })
                .children(h.text.children(String(index)))
            )
          )
      })
  })
  const events: Array<VirtualListEvents> = []
  const mounted = await FakeFabric.mount((root) =>
    Renderer.mount(Screen, {}, root)
  )
  const settle = async () => {
    for (let i = 0; i < 4; i++) await mounted.settle()
  }
  const scroll = () => mounted.find((n) => n.viewName.endsWith("ScrollView"))
  const content = () =>
    mounted.find((n) => n.viewName.endsWith("ScrollContentView"))
  const textOf = (n: FakeFabric.ShadowNode): string =>
    n.viewName === "RCTRawText"
      ? String(n.props.text)
      : n.children.map(textOf).join("")
  // The content's children: text, a row's index, or a spacer's size.
  const children = () =>
    content().children.map((n) =>
      n.children.length === 0
        ? "s" + String(n.props.height ?? n.props.width)
        : textOf(n)
    ).join(" ")
  const row = (index: number) =>
    content().children.find((n) =>
      n.children.length > 0 && textOf(n) === String(index)
    )!
  const emit = async (
    node: FakeFabric.ShadowNode,
    type: string,
    payload: object
  ) => {
    mounted.fabric.emit(node, type, payload)
    await settle()
  }
  // The scroll lays out 400 points tall, below a 20-point header.
  const layOut = async () => {
    await emit(scroll(), "topLayout", {
      layout: { x: 0, y: 0, width: 300, height: 400 }
    })
    await emit(content().children[1]!, "topLayout", {
      layout: { x: 0, y: 20, width: 300, height: 0 }
    })
  }
  const scrollTo = (y: number, length = 40020) =>
    emit(scroll(), "topScroll", {
      contentOffset: { x: 0, y },
      contentSize: { width: 300, height: length },
      layoutMeasurement: { width: 300, height: 400 }
    })
  const measure = (index: number, y: number, height: number) =>
    emit(row(index), "topLayout", { layout: { x: 0, y, width: 300, height } })
  const setProps = async (props: VirtualListProps) => {
    mounted.root.send(Message.Set({ props }))
    await settle()
  }
  const scrolls = () =>
    mounted.fabric.commands.filter(([, name]) =>
      name === "scrollTo" || name === "scrollToEnd"
    ).map(([, name, args]) => name === "scrollToEnd" ? "end" : args[1])
  return {
    ...mounted,
    settle,
    scroll,
    content,
    children,
    emit,
    layOut,
    scrollTo,
    measure,
    setProps,
    events,
    scrolls,
    row
  }
}

const span = (start: number, end: number) =>
  Array.from({ length: end - start + 1 }, (_, i) => start + i).join(" ")

describe("VirtualList", () => {
  it("renders the first rows, then the window around the viewport, and nothing for a scroll that keeps it", async () => {
    const list = await setup({ count: 1000, itemSize: 40 })
    assert.strictEqual(list.children(), "header s0 " + span(0, 9) + " s39600")

    await list.layOut()
    await list.scrollTo(2020)
    assert.strictEqual(
      list.children(),
      "header s1880 " + span(47, 62) + " s37480"
    )
    await list.scrollTo(2030)
    const commits = list.fabric.calls.completeRoot
    // A scroll that leaves the same rows visible renders nothing.
    await list.scrollTo(2040)
    assert.strictEqual(list.fabric.calls.completeRoot, commits)
    await list.close()
  })

  it("emits Scrolled with the visible rows and the edges, also where a request scrolled", async () => {
    const list = await setup({ count: 100, itemSize: 40 })
    await list.layOut()
    await list.scrollTo(0, 4020)
    await list.scrollTo(2020, 4020)
    await list.scrollTo(3620, 4020)
    await list.scrollTo(2020, 4020)
    await list.setProps({
      count: 100,
      itemSize: 40,
      scrollTo: { target: Virtualizer.ScrollTarget.Index({ index: 30 }) }
    })
    await list.scrollTo(1220, 4020)
    assert.deepStrictEqual(
      list.events.map((
        { atEnd, atStart, first, last }
      ) => [first, last, atStart, atEnd]),
      [
        [0, 9, true, false],
        [50, 59, false, false],
        [90, 99, false, true],
        [50, 59, false, false],
        [30, 39, false, false]
      ]
    )
    await list.close()
  })

  it("scrolls to a waiting key once it arrives, re-aims as sizes move it, and stops on a drag", async () => {
    const keys = Array.from({ length: 1000 }, (_, i) => "k" + i)
    const scrollTo = {
      target: Virtualizer.ScrollTarget.Key({ key: "target" })
    }
    const list = await setup({ keys, itemSize: 40, scrollTo })
    assert.deepStrictEqual(list.scroll().props.maintainVisibleContentPosition, {
      minIndexForVisible: 0
    })
    await list.layOut()
    await list.scrollTo(0)
    assert.deepStrictEqual(list.scrolls(), [])

    const withTarget = keys.map((key, i) => i === 500 ? "target" : key)
    await list.setProps({ keys: withTarget, itemSize: 40, scrollTo })
    assert.deepStrictEqual(list.scrolls(), [20 + 500 * 40])
    assert.include(list.children(), " 500 ")

    // Every item measured so far is 80 tall, so the rest are taken to be too.
    await list.measure(500, 20 + 500 * 40, 80)
    assert.deepStrictEqual(list.scrolls(), [20 + 500 * 40, 20 + 500 * 80])

    // Once there, a drag drops the request.
    await list.scrollTo(20 + 500 * 80, 20 + 1000 * 80)
    await list.emit(list.scroll(), "topScrollBeginDrag", {})
    await list.measure(501, 20 + 501 * 80, 60)
    assert.strictEqual(list.scrolls().length, 2)
    await list.close()
  })

  it("keeps the active sticky row with spacers, holds rows when content grows, and anchors scroll on the window's first row", async () => {
    const keys = Array.from({ length: 1000 }, (_, i) => "k" + i)
    const list = await setup({ keys, itemSize: 40, sticky: [0, 100, 400] })
    await list.layOut()
    await list.scrollTo(20 + 300 * 40)
    assert.strictEqual(
      list.children(),
      "header s4000 100 s7840 " + span(297, 312) + " s27480"
    )

    // Rows 100 and 297 to 312 grow to 80 around the spacers native still has.
    const rows = [100, ...Array.from({ length: 16 }, (_, i) => 297 + i)]
    rows.map(list.row).forEach((row, i) =>
      list.fabric.emit(row, "topLayout", {
        layout: {
          x: 0,
          y: i === 0 ? 4020 : 11940 + (i - 1) * 80,
          width: 300,
          height: 80
        }
      })
    )
    await list.settle()
    const grown = 40020 + 17 * 40
    await list.emit(list.content(), "topLayout", {
      layout: { x: 0, y: 0, width: 300, height: grown }
    })
    assert.include(list.children(), " 300 ")
    assert.strictEqual(list.events[list.events.length - 1]!.first, 300)

    // Native keeps row 300 in place, then a scroll moves to row 301.
    await list.scrollTo(11940 + 3 * 80, grown)
    assert.strictEqual(list.events[list.events.length - 1]!.first, 300)
    await list.scrollTo(11940 + 4 * 80, grown)
    assert.strictEqual(list.events[list.events.length - 1]!.first, 301)
    await list.close()
  })

  it("corrects scroll filtering by where native placed the first row, and falls back when that row is gone", async () => {
    const list = await setup({ count: 1000, itemSize: 40 })
    await list.layOut()
    await list.scrollTo(2035)
    // Row 47 is 10 points lower than estimated, so 2025 starts in row 49.
    await list.measure(47, 1910, 40)
    await list.scrollTo(2025)
    assert.strictEqual(list.events[list.events.length - 1]!.first, 49)

    await list.setProps({ count: 10, itemSize: 40 })
    await list.scrollTo(20, 420)
    const last = list.events[list.events.length - 1]!
    assert.deepStrictEqual([last.first, last.offset], [0, 0])
    await list.close()
  })

  it("drops where native placed a row on switching to fixed sizes, before any native event", async () => {
    const sizes = Array.from({ length: 1000 }, (_, i) => i === 900 ? 120 : 40)
    const list = await setup({ count: 1000, itemSize: 40, sizes })
    await list.layOut()
    await list.scrollTo(2020, 40100)
    await list.measure(47, 1900, 40)
    // Swapping rows 0 and 900 moves row 47 down 80 points, but keeps the
    // content's length, so native sends nothing while the rows are fixed.
    const swapped = sizes.map((_, i) => i === 0 ? 120 : 40)
    await list.setProps({
      count: 1000,
      itemSize: 40,
      sizes: swapped,
      measure: false
    })
    await list.setProps({ count: 1000, itemSize: 40, sizes: swapped })
    await list.scrollTo(2060, 40100)
    assert.strictEqual(list.events[list.events.length - 1]!.first, 49)
    await list.close()
  })

  it("reports scrolling through the momentum after a drag, or until 100ms after a drag without one", async () => {
    const list = await setup({ count: 1000, itemSize: 40 })
    await list.layOut()
    await list.scrollTo(400)
    const scrolling = () => list.events[list.events.length - 1]!.scrolling
    const wait = async () => {
      await new Promise((resolve) => setTimeout(resolve, 150))
      await list.settle()
    }
    await list.emit(list.scroll(), "topScrollBeginDrag", {})
    assert.isTrue(scrolling())
    // Native sends the momentum's start as the drag ends.
    list.fabric.emit(list.scroll(), "topScrollEndDrag", {})
    list.fabric.emit(list.scroll(), "topMomentumScrollBegin", {})
    await wait()
    assert.isTrue(scrolling())
    await list.emit(list.scroll(), "topMomentumScrollEnd", {})
    assert.isFalse(scrolling())

    await list.emit(list.scroll(), "topScrollBeginDrag", {})
    list.fabric.emit(list.scroll(), "topScrollEndDrag", {})
    assert.isTrue(scrolling())
    await wait()
    assert.isFalse(scrolling())
    await list.close()
  })

  it("follows the end as the content grows", async () => {
    const list = await setup({ count: 100, itemSize: 40, followEnd: true })
    await list.layOut()
    await list.scrollTo(4020 - 400, 4020)
    await list.emit(list.content(), "topLayout", {
      layout: { x: 0, y: 0, width: 300, height: 4100 }
    })
    assert.deepStrictEqual(list.scrolls(), ["end"])
    await list.close()
  })

  it("sizes the rows with measure: false, along the axis it scrolls", async () => {
    const list = await setup({
      count: 100,
      itemSize: 40,
      measure: false,
      horizontal: true
    })
    assert.strictEqual(
      list.scroll().props.maintainVisibleContentPosition,
      undefined
    )
    assert.strictEqual(list.scroll().props.horizontal, true)
    assert.strictEqual(list.content().children[2]!.props.width, 40)
    assert.strictEqual(list.children(), "header s0 " + span(0, 9) + " s3600")
    await list.close()
  })
})

const section = 100

const rowsOf = (first: number, count: number) => {
  const rows = Array.from({ length: count }, (_, i) => first + i)
  return {
    rows,
    keys: rows.map(String),
    sticky: rows.flatMap((row, i) => row % section === 0 ? [i] : [])
  }
}

// A list in sections of 100 rows, with a docked header for each.
const Sections = Native.component({
  name: "Sections",
  model: Schema.Struct({
    rows: Schema.Array(Schema.Number),
    keys: Schema.Array(Schema.String),
    sticky: Schema.Array(Schema.Number),
    scrollTo: Schema.NullOr(Virtualizer.ScrollTo),
    // The keys of rows that grew, which show a `+`.
    grown: Schema.Array(Schema.String),
    measure: Schema.Boolean,
    pinned: Schema.Boolean
  }),
  message: UiSchema.TaggedEnum({
    Jumped: { key: Schema.String },
    Prepended: {},
    Appended: {},
    Grown: { key: Schema.String },
    Fixed: {},
    Unpinned: {}
  })
}).make({
  init: () => ({
    ...rowsOf(0, 10_000),
    scrollTo: null,
    grown: [],
    measure: true,
    pinned: true
  }),
  update: {
    Appended: ({ model }) => ({
      ...model,
      ...rowsOf(model.rows[0]!, model.rows.length + 20)
    }),
    Grown: ($, { key }) => $.evolve({ grown: (keys) => [...keys, key] }),
    Fixed: ($) => $.evolve({ measure: () => false }),
    Unpinned: ($) => $.evolve({ pinned: () => false }),
    Jumped: ($, { key }) =>
      $.evolve({
        scrollTo: (last) => ({
          target: Virtualizer.ScrollTarget.Key({ key }),
          id: Number(last?.id ?? 0) + 1
        })
      }),
    Prepended: ({ model }) => ({
      ...model,
      ...rowsOf(model.rows[0]! - 20, model.rows.length + 20)
    })
  },
  view: (h, model) =>
    VirtualList(h, {
      props: {
        keys: model.keys,
        itemSize: 48,
        measure: model.measure,
        sticky: model.sticky,
        ...(model.scrollTo === null ? {} : { scrollTo: model.scrollTo })
      },
      view: (list) =>
        list.list(h.scroll.style({ flex: 1 })).children(
          list.items.map((index) => {
            const row = model.rows[index]!
            const header = row % section === 0
            return list.item({
              element: h.view.key(model.keys[index]!).pipe(
                header && model.pinned ? Animation.stickyHeader() : identity
              ),
              index
            }).children(
              h.text.children(
                header
                  ? (model.pinned ? "S" : "H") + row / section
                  : String(row) +
                    (model.grown.includes(model.keys[index]!) ? "+" : "")
              )
            )
          }),
          h.view.key("footer").children(h.text.children("End"))
        )
    })
})

// Headers are 30 tall; rows are 40 or 90, and 13 more every seventh, so
// none is the 48 the list estimates. A row that grew is 50 more.
const sizeOf = (label: string): number =>
  label === "End"
    ? 60
    : /^[SH]/.test(label)
    ? 30
    : label.endsWith("+")
    ? sizeOf(label.slice(0, -1)) + 50
    : (Number(label) % 5 === 0 ? 90 : 40) + (Number(label) % 7 === 0 ? 13 : 0)

// Lays the list out on a fake iOS, as Fabric would, and mounts each JS
// task's last commit: native keeps the scroll on the first view below the
// offset, then shows the frame with the animated graph of the last mount,
// and only then runs the graph operations the task sent.
const sections = async () => {
  const animated = FakeAnimated.make()
  animated.ios(true, true)
  const t = await FakeFabric.mount(
    (root) => Renderer.mount(Sections, {}, root),
    {
      os: "ios",
      module: (name) =>
        name === "NativeAnimatedModule" ? animated.module : undefined
    }
  )
  const { fabric } = t
  const viewport = 400
  const textOf = (n: FakeFabric.ShadowNode): string =>
    n.viewName === "RCTRawText"
      ? String(n.props.text)
      : n.children.map(textOf).join("")
  const scrollOf = (nodes: ReadonlyArray<FakeFabric.ShadowNode>) =>
    FakeFabric.find(nodes, FakeFabric.byName("RCTScrollView"))!
  const contentOf = (nodes: ReadonlyArray<FakeFabric.ShadowNode>) =>
    FakeFabric.find(nodes, FakeFabric.byName("RCTScrollContentView"))
  // Each laid out view's y and size, by tag.
  const frames = new Map<number, readonly [number, number]>()
  let length = 0
  const layOut = (nodes: ReadonlyArray<FakeFabric.ShadowNode>) => {
    const content = contentOf(nodes)
    if (content === undefined) return
    let y = 0
    for (const k of content.children) {
      // Spacers, and items with `measure: false`, have the list's height.
      const size = k.props.height === undefined
        ? sizeOf(textOf(k))
        : Number(k.props.height)
      y += Number(k.props.marginTop ?? 0)
      fabric.place(k, [0, y, 300, size])
      frames.set(k.tag, [y, size])
      y += size
    }
    fabric.place(scrollOf(nodes), [0, 0, 300, viewport])
    fabric.place(content, [0, 0, 300, y])
    length = y
  }
  let offset = 0
  const scrolled = () => {
    const scroll = scrollOf(fabric.committed())
    animated.scroll(scroll.tag, { y: offset })
    fabric.emit(scroll, "topScroll", {
      contentOffset: { x: 0, y: offset },
      contentSize: { width: 300, height: length },
      layoutMeasurement: { width: 300, height: viewport }
    })
  }
  // What the last mount showed: each view's layout y, in the order React
  // Native mounts them, which puts a higher `zIndex` later, and the docked
  // header.
  let shown: ReadonlyArray<FakeFabric.ShadowNode> = []
  let shownAt = new Map<number, readonly [number, number]>()
  // A view's frame on screen, with the translation the graph gives it.
  const frameOf = (
    k: FakeFabric.ShadowNode,
    [y, size]: readonly [number, number]
  ) => {
    const transform: any = animated.view(k.tag)?.transform ?? k.props.transform
    return [y + (transform?.[0].translateY ?? 0), size] as const
  }
  let docked: { readonly tag: number; readonly y: number } | undefined
  const errors: Array<string> = []
  const sent = new Map<number, string>()
  let commands = 0
  const mount = (nodes: ReadonlyArray<FakeFabric.ShadowNode>) => {
    const content = contentOf(nodes)
    if (content === undefined) return
    // maintainVisibleContentPosition, as React Native's scroll view: before
    // mounting, the first view from `minIndexForVisible` whose frame ends
    // past the offset, or else the last; after, the scroll follows it.
    const { minIndexForVisible } = scrollOf(nodes).props
      .maintainVisibleContentPosition as { readonly minIndexForVisible: number }
    const kept = shown.slice(minIndexForVisible).find((k, i, all) => {
      const [y, size] = frameOf(k, shownAt.get(k.tag)!)
      return y + size > offset || i === all.length - 1
    })
    const now = kept && content.children.find((k) => k.tag === kept.tag)
    if (kept !== undefined && now !== undefined) {
      const was = frameOf(kept, shownAt.get(kept.tag)!)[0]
      const at = frameOf(now, frames.get(now.tag)!)[0]
      if (Math.abs(at - was) > 0.5) {
        offset += at - was
        scrolled()
      }
    }
    // The frame: where each header shows, against where it should.
    const headers = content.children.filter((k) =>
      k.children.length > 0 && textOf(k).startsWith("S")
    )
    let top: typeof docked
    headers.forEach((k, i) => {
      const [y, size] = frames.get(k.tag)!
      const next = headers[i + 1]
      const limit = next === undefined
        ? Infinity
        : frames.get(next.tag)![0] - size - y
      const want = y + Math.min(Math.max(0, offset - y), limit) - offset
      // The graph's transform, or Fabric's until the graph reaches the view.
      const transform: any = animated.view(k.tag)?.transform ??
        k.props.transform
      const at = y + (transform?.[0].translateY ?? 0) - offset
      const visible = (n: number) => n > -size && n < viewport
      if ((visible(want) || visible(at)) && Math.abs(at - want) > 0.5) {
        errors.push(`${textOf(k)} at ${at} for ${want}, offset ${offset}`)
      }
      if (y <= offset + 1) top = { tag: k.tag, y }
    })
    if (
      docked !== undefined && top?.tag === docked.tag &&
      Math.abs(top.y - docked.y) > 0.5
    ) errors.push(`${docked.tag} docked moved from ${docked.y} to ${top.y}`)
    docked = top
    animated.flush()
    shown = content.children.map((k, i) => [k, i] as const).sort((
      [a, i],
      [b, j]
    ) => Number(a.props.zIndex ?? 0) - Number(b.props.zIndex ?? 0) || i - j)
      .map(([k]) => k)
    shownAt = new Map(content.children.map((k) => [k.tag, frames.get(k.tag)!]))
    // Native reports layouts that changed, then runs the list's scrolls.
    for (const k of [scrollOf(nodes), content, ...content.children]) {
      const rect = k === content
        ? [0, length] as const
        : frames.get(k.tag) ?? [0, viewport] as const
      const layout = `${rect[0]},${rect[1]}`
      if (sent.get(k.tag) === layout) continue
      sent.set(k.tag, layout)
      fabric.emit(k, "topLayout", {
        layout: { x: 0, y: rect[0], width: 300, height: rect[1] }
      })
    }
    run()
  }
  // Native runs the list's scrolls as it gets them.
  const run = () => {
    for (const [, name, args] of fabric.commands.slice(commands)) {
      if (name !== "scrollTo") continue
      offset = Math.max(0, Math.min(Number(args[1]), length - viewport))
      scrolled()
    }
    commands = fabric.commands.length
  }
  fabric.layOutWith(layOut, mount)
  layOut(fabric.committed())
  mount(fabric.committed())
  // Until native and the list agree.
  const idle = async () => {
    let quiet = 0
    let last = -1
    for (let i = 0; quiet < 5; i++) {
      if (i === 200) throw new Error("native and the list never settled")
      await new Promise((r) => setTimeout(r, 0))
      const now = fabric.calls.completeRoot ?? 0
      // Fabric runs a commit's commands after its mount, and others now.
      if (now === last) run()
      quiet = now === last ? quiet + 1 : 0
      last = now
    }
  }
  await idle()
  // A drag, which also ends a scroll the list asked for.
  const drag = async (by: number, steps: number) => {
    const scroll = scrollOf(fabric.committed())
    fabric.emit(scroll, "topScrollBeginDrag", {})
    for (let i = 0; i < steps; i++) {
      offset = Math.max(0, Math.min(offset + by, length - viewport))
      scrolled()
      await idle()
      passed.add(label()!)
    }
    fabric.emit(scrollOf(fabric.committed()), "topScrollEndDrag", {})
    await idle()
  }
  // The headers docked during drags.
  const passed = new Set<string>()
  // The header docked now.
  const label = () =>
    contentOf(fabric.committed())!.children.filter((k) =>
      k.children.length > 0 && textOf(k).startsWith("S") &&
      frames.get(k.tag)![0] <= offset + 1
    ).map(textOf).at(-1)
  return {
    ...t,
    /** The length of the content native last laid out. */
    length: () => length,
    /** Where native last laid out the item showing `text`. */
    at: (text: string) => {
      const k = contentOf(fabric.committed())!.children.find((k) =>
        textOf(k) === text
      )
      return k && frames.get(k.tag)![0]
    },
    errors,
    idle,
    drag,
    label,
    passed
  }
}

describe("VirtualList with sticky headers", () => {
  it(
    "keeps a docked header where native laid it out, across sections both ways, a jump and a prepend",
    { timeout: 30_000 },
    async () => {
      const t = await sections()
      try {
        t.root.send({ _tag: "Jumped", key: "5000" })
        await t.idle()
        assert.strictEqual(t.label(), "S50")
        await t.drag(130, 70)
        await t.drag(-130, 140)
        assert.deepStrictEqual([...t.passed].sort(), [
          "S48",
          "S49",
          "S50",
          "S51"
        ])
        t.root.send({ _tag: "Prepended" })
        await t.idle()
        await t.drag(-130, 10)
        t.root.send({ _tag: "Jumped", key: "8050" })
        await t.idle()
        assert.strictEqual(t.label(), "S80")
        // Far in one scroll, as with the scroll indicator, where the header
        // mounts docked. Back, since native keeps the scroll on the spacer
        // after the items when one goes past them all.
        await t.drag(-52_000, 1)
        assert.strictEqual(t.label(), "S70")
        await t.drag(130, 5)
        assert.deepStrictEqual(t.errors, [])
      } finally {
        await t.close()
      }
    }
  )

  it("keeps a docked header in place as a row above it grows", async () => {
    const t = await sections()
    try {
      t.root.send({ _tag: "Jumped", key: "5000" })
      await t.idle()
      await t.drag(10, 1)
      assert.strictEqual(t.label(), "S50")
      // Overscan rows before the header, in its run, then one after it.
      for (const key of ["4999", "4998", "5001"]) {
        t.root.send({ _tag: "Grown", key })
        await t.idle()
      }
      await t.drag(-130, 3)
      assert.strictEqual(t.label(), "S49")
      assert.deepStrictEqual(t.errors, [])
    } finally {
      await t.close()
    }
  })

  it("grows the content by the rows appended after the window, with a footer", async () => {
    const t = await sections()
    try {
      t.root.send({ _tag: "Fixed" })
      await t.idle()
      await t.drag(10, 1)
      assert.strictEqual(t.label(), "S0")
      const length = t.length()
      t.root.send({ _tag: "Appended" })
      await t.idle()
      assert.strictEqual(t.length(), length + 20 * 48)
      assert.deepStrictEqual(t.errors, [])
    } finally {
      await t.close()
    }
  })

  it("puts the rows back where the list has them once its headers stop docking", async () => {
    const t = await sections()
    try {
      t.root.send({ _tag: "Fixed" })
      await t.idle()
      t.root.send({ _tag: "Jumped", key: "5000" })
      await t.idle()
      await t.drag(10, 1)
      t.root.send({ _tag: "Prepended" })
      await t.idle()
      t.root.send({ _tag: "Unpinned" })
      await t.idle()
      await t.drag(-1_000_000, 1)
      assert.strictEqual(t.at("-20"), 0)
    } finally {
      await t.close()
    }
  })

  it("holds the items of a new surface after a commit that throws", async () => {
    const first = await sections()
    try {
      // A spacer's margin the hold takes back has it commit again, which
      // throws.
      const find = (
        n: NativeHost.NativeNode
      ): NativeHost.NativeNode | undefined => {
        if (n.inner !== undefined) return n
        for (let k = n.first; k !== undefined; k = k.next) {
          const found = find(k)
          if (found !== undefined) return found
        }
      }
      const spacer = find(first.made.root)!.inner!.first!
      const { ui } = first.fabric
      const complete = ui.completeRoot
      let calls = 0
      ui.completeRoot = (tag, set) => {
        if (++calls === 2) throw new Error("boom")
        complete(tag, set)
      }
      spacer.host.set(spacer, "marginTop", 100)
      try {
        assert.throws(() => spacer.host.commit(), "boom")
      } finally {
        ui.completeRoot = complete
      }
    } finally {
      await first.close()
    }
    const t = await sections()
    try {
      t.root.send({ _tag: "Fixed" })
      await t.idle()
      t.root.send({ _tag: "Jumped", key: "5000" })
      await t.idle()
      await t.drag(10, 1)
      t.root.send({ _tag: "Prepended" })
      await t.idle()
      assert.deepStrictEqual(t.errors, [])
    } finally {
      await t.close()
    }
  })

  it("keeps a docked header in place across a prepend with fixed sizes", async () => {
    const t = await sections()
    try {
      t.root.send({ _tag: "Fixed" })
      await t.idle()
      t.root.send({ _tag: "Jumped", key: "5000" })
      await t.idle()
      await t.drag(10, 1)
      assert.strictEqual(t.label(), "S50")
      t.root.send({ _tag: "Prepended" })
      await t.idle()
      assert.strictEqual(t.label(), "S50")
      await t.drag(-130, 10)
      assert.strictEqual(t.label(), "S49")
      assert.deepStrictEqual(t.errors, [])
    } finally {
      await t.close()
    }
  })
})
