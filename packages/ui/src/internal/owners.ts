/**
 * Which instance of a mounted root owns a host node: the walk behind
 * `Renderer.instanceAt` and `BrowserHost.instancesAt`.
 *
 * @internal
 */
import type * as View from "../View.ts"
import type * as Kernel from "./kernel.ts"
import type * as runtime from "./runtime.ts"

/**
 * The containers of the roots mounted in one host's node space, each with its
 * number of live mounts, so a lookup leaves a nested root's nodes to that
 * root. Node handles are only compared within a space: another host's may
 * collide.
 *
 * @internal
 */
export type Mounts = Map<unknown, number>

/** The DOM's space, shared by `Renderer.mount` and `BrowserHost.mount`. @internal */
export const dom: Mounts = new Map()

const spaces = new WeakMap<object, Mounts>()

/** @internal */
export const mountsOf = (host: object): Mounts => {
  let mounts = spaces.get(host)
  if (mounts === undefined) spaces.set(host, mounts = new Map())
  return mounts
}

/** Counts a mount in `container`, and returns its release. @internal */
export const register = (mounts: Mounts, container: unknown) => {
  mounts.set(container, (mounts.get(container) ?? 0) + 1)
  return (): void => {
    const left = mounts.get(container)! - 1
    if (left === 0) mounts.delete(container)
    else mounts.set(container, left)
  }
}

/**
 * Returns a lookup of the instance that owns a node of `root`. Lookups made
 * with one function share an index of each sibling list, so make one per
 * batch. Ancestry comes from the host's `parentOf`; `exclude` rejects nodes
 * that mustn't fall back to a rendered ancestor's owner.
 *
 * @internal
 */
export const lookup = (
  root: runtime.Root,
  exclude?: (node: unknown) => boolean
): (node: unknown) => Kernel.Instance | undefined => {
  const inst = root.instance as unknown as Kernel.Instance
  const parentOf: (node: unknown) => unknown = inst.tree.host.parentOf
  const levels = new Map<unknown, Map<unknown, Kernel.Rec>>()
  const level = (recs: Kernel.Rec | ReadonlyArray<Kernel.Rec>) => {
    let byNode = levels.get(recs)
    if (byNode === undefined) {
      levels.set(recs, byNode = new Map())
      byNodeOf(recs, byNode)
    }
    return byNode
  }
  return (node) => {
    if (inst.closed || inst.rendered === undefined) return undefined
    const path: Array<unknown> = []
    for (let at = node; at !== root.container; at = parentOf(at)) {
      if (at == null) return undefined
      path.push(at)
    }
    let found: Kernel.Rec | undefined
    for (
      let recs: Kernel.Rec | ReadonlyArray<Kernel.Rec> | undefined =
        inst.rendered;
      recs !== undefined;
      recs = found!.kids
    ) {
      const byNode = level(recs)
      const hit = path.find((at) => byNode.has(at))
      if (hit === undefined) break
      found = byNode.get(hit)!
    }
    if (found === undefined) return undefined
    for (const at of path) {
      if (at === found.node) break
      // Another root's nodes don't fall back to this root's elements.
      if (exclude?.(at) || root.mounts.has(parentOf(at))) return undefined
    }
    // Composed parts each add a layer; the outermost owner is the one the view used.
    const layers = (found.v as View.Element<any, any>).owned
    return layers?.length
      ? layers.reduce(
        (outer, layer) =>
          layer.owner.path.length < outer.path.length ? layer.owner : outer,
        layers[0]!.owner
      ) as unknown as Kernel.Instance
      : found.inst
  }
}

const byNodeOf = (
  recs: Kernel.Rec | ReadonlyArray<Kernel.Rec>,
  byNode: Map<unknown, Kernel.Rec>
): void => {
  for (const rec of Array.isArray(recs) ? recs : [recs as Kernel.Rec]) {
    const inner = rec.kids ?? rec.inst?.rendered
    if (rec.node !== undefined) byNode.set(rec.node, rec)
    else if (inner !== undefined) byNodeOf(inner, byNode)
  }
}
