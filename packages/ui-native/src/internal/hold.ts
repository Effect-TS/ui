/**
 * Keeps the items a `VirtualList` renders where native laid them out, in a
 * scroll view with docked headers, so a header doesn't move under the
 * native driver. Loaded by `Animation.stickyHeader`, so a list that docks
 * no headers bundles none of it.
 *
 * @internal
 */
import type { NativeNode } from "../NativeHost.ts"
import { props } from "./kinds.ts"
import { mounted } from "./node.ts"
import { rectOf } from "./touch.ts"

// The spacers `VirtualList` marks: `true` before the list's first item,
// `"after"` after its last rendered one, and otherwise its key.
const spacers = new WeakMap<NativeNode, unknown>()
// Where each item of a scroll view's content was before the commit.
const before = new Map<NativeNode, Map<NativeNode, number>>()

/** @internal */
export const installHold = () =>
  props.set("virtualListSpacer", (n, role) => {
    if (role === undefined) spacers.delete(n)
    else spacers.set(n, role)
  })

/**
 * Notes where the items of each vertical scroll view's content are, if the
 * commit changes it and it has a list's spacers.
 *
 * @internal
 */
export const record = (scrolls: Iterable<NativeNode>) => {
  before.clear()
  for (const n of scrolls) {
    const content = n.inner
    if (
      content === undefined || !content.dirty || n.props.horizontal === true ||
      !mounted(n)
    ) continue
    let k = content.first
    while (k !== undefined && !spacers.has(k)) k = k.next
    if (k === undefined) continue
    const origin = rectOf(content, false)
    if (origin == null) continue
    const was = new Map<NativeNode, number>()
    for (let k = content.first; k !== undefined; k = k.next) {
      const rect = spacers.has(k) ? undefined : rectOf(k, false)
      if (rect != null) was.set(k, rect[1]! - origin[1]!)
    }
    before.set(n, was)
  }
}

// Each held spacer's height as the list gave it, and as it was held.
const sizes = new WeakMap<NativeNode, readonly [number, number]>()

const same = (a: number, b: number) => Math.abs(a - b) < 0.5

const put = (k: NativeNode, key: string, value: number) => {
  if (!same((k.props[key] as number | undefined) ?? 0, value)) {
    k.host.set(k, key, value)
  }
}

interface Run {
  readonly spacer: NativeNode
  readonly top: boolean
  /** The height the list gave its spacer. */
  readonly size: number
  /** Where its items start, and their length. */
  readonly at: number
  length: number
  /** Where its items should start. */
  to: number | undefined
}

/**
 * Once Fabric lays the commit out, puts each run of items between spacers
 * back where it was by resizing the spacer before it, which the host
 * commits again before native mounts. The run of the docked header, the
 * last header at or above `offset`, keeps the header in place; when a
 * spacer can't shrink enough, the runs above it move up and those below it
 * down, where native keeps the scroll on the rows. Only at the start of the
 * content does the docked header have to move.
 *
 * The list measures scrolls from where its first spacer is, so a margin
 * puts that spacer where the list's sizes have it before the last run.
 *
 * @internal
 */
export const hold = (
  n: NativeNode,
  header: (k: NativeNode) => boolean,
  offset: number
) => {
  const was = before.get(n)
  if (was === undefined) return
  before.delete(n)
  const origin = rectOf(n.inner!, false)
  if (origin == null) return
  const runs: Array<Run> = []
  let pivot = -1
  let start = 0
  for (let k = n.inner!.first; k !== undefined; k = k.next) {
    const rect = rectOf(k, false)
    if (rect == null) continue
    const at = rect[1]! - origin[1]!
    const size = rect[3]!
    const role = spacers.get(k)
    // The caller's children after the list's are not held.
    if (role === "after") break
    if (role !== undefined) {
      if (runs.length === 0) {
        start = at - ((k.props.marginTop as number | undefined) ?? 0)
      }
      const held = sizes.get(k)
      runs.push({
        spacer: k,
        top: role === true,
        size: held !== undefined && same(held[1], size) ? held[0] : size,
        at: at + size,
        length: 0,
        to: undefined
      })
      continue
    }
    const run = runs[runs.length - 1]
    if (run === undefined) continue
    run.length = at + size - run.at
    const y = was.get(k)
    if (y === undefined) continue
    if (header(k) && y <= offset) {
      run.to = run.at + y - at
      pivot = runs.length - 1
    } else run.to ??= run.at + y - at
  }
  if (runs.length === 0 || runs[runs.length - 1]!.length === 0) return
  // A new run keeps its place next to the run after it, or else before it.
  let shift: number | undefined
  for (let j = runs.length - 1; j >= 0; j--) {
    const run = runs[j]!
    if (run.to !== undefined) shift = run.to - run.at
    else if (shift !== undefined) run.to = run.at + shift
  }
  shift = 0
  for (const run of runs) {
    if (run.to !== undefined) shift = run.to - run.at
    else run.to = run.at + shift
  }
  // Below the docked header, a run moves down to make room; above it, up.
  const down = (from: number) => {
    for (let j = Math.max(from, 1); j < runs.length; j++) {
      const above = runs[j - 1]!
      runs[j]!.to = Math.max(runs[j]!.to!, above.to! + above.length)
    }
  }
  down(pivot + 1)
  for (let j = pivot - 1; j >= 0; j--) {
    const run = runs[j]!
    run.to = Math.min(run.to!, runs[j + 1]!.to! - run.length)
  }
  // Before the list's first item, the space is what the list gave it.
  const first = runs[0]!
  first.to = first.top ? start + first.size : Math.max(first.to!, start)
  down(1)
  // Where the list's sizes put the first spacer, before the last run.
  let from = runs[runs.length - 1]!.to!
  for (let j = 0; j < runs.length; j++) {
    from -= runs[j]!.size + (j < runs.length - 1 ? runs[j]!.length : 0)
  }
  from = first.top ? start : Math.min(from, first.to!)
  put(first.spacer, "marginTop", from - start)
  for (const run of runs) {
    const size = run.to! - from
    from = run.to! + run.length
    if (!same(size, run.size)) sizes.set(run.spacer, [run.size, size])
    else sizes.delete(run.spacer)
    put(run.spacer, "height", size)
  }
}

/**
 * Gives the spacers of a scroll view that no longer holds its items the
 * geometry the list gave them.
 *
 * @internal
 */
export const unhold = (n: NativeNode) => {
  for (let k = n.inner?.first; k !== undefined; k = k.next) {
    if (!spacers.has(k)) continue
    const held = sizes.get(k)
    sizes.delete(k)
    // A size the list changed since is already the list's.
    if (held !== undefined && same(held[1], k.props.height as number)) {
      put(k, "height", held[0])
    }
    if (k.props.marginTop !== undefined) k.host.set(k, "marginTop", undefined)
  }
}
