import type * as View from "../View.ts"
import type { Instance, Rec } from "./kernel.ts"
import {
  checkChildPaths,
  checkContentPaths,
  checkFallbackPaths,
  type ChildPaths
} from "./paths.ts"

export const dev: boolean = true

export const checkKeys = (
  path: string,
  views: ReadonlyArray<View.Node<any, any>>
): void => {
  let seen: Set<string> | undefined
  for (let index = 0; index < views.length; index++) {
    const view = views[index]!
    if (view._tag !== "Element" || view.elementKey === undefined) continue
    const key = view.tag + "[" + view.elementKey + "]"
    if ((seen ??= new Set()).has(key)) {
      throw new Error(path + ": two siblings share the key " + key)
    }
    seen.add(key)
  }
}

export const checkPaths = (
  inst: Instance,
  tree: View.Node<any, any>
): Instance | undefined => {
  const placed = checkChildPaths(inst.path, tree).placed
  if (placed === undefined) placedBy.delete(inst)
  else placedBy.set(inst, placed)
  const at = inst.at
  if (at === undefined || (at.v as View.Child<any, any>).view === undefined) {
    return undefined
  }
  const author = inst.parent!
  if (authors.has(author)) return undefined
  authors.add(author)
  return author
}

const placedBy = new WeakMap<Instance, ReadonlySet<string>>()
const authors = new Set<Instance>()

export const checkPlaced = (author: Instance): void => {
  authors.delete(author)
  if (author.closed || author.rendered === undefined) return
  const taken = new Set(placedBy.get(author))
  const visit = (rec: Rec): void => {
    const view = rec.v
    if (view._tag === "Child") {
      if (rec.kids !== undefined || view.view === undefined) return
      const inst = rec.inst
      for (const name of placedBy.get(inst) ?? []) {
        if (taken.has(name)) {
          throw new Error(
            author.path + " places its slot " + name +
              " twice, in the view it gives " + inst.path
          )
        }
        taken.add(name)
      }
      if (inst.rendered !== undefined) visit(inst.rendered)
    } else if (view._tag === "Element" && rec.kids !== undefined) {
      for (const kid of rec.kids) visit(kid)
    }
  }
  visit(author.rendered)
}

export const checkContent = (
  path: string,
  views: ReadonlyArray<View.Node<any, any>>
): void => {
  if (views.length > 1) checkKeys(path, views)
  checkContentPaths(path, views)
}

export const checkShown = (
  path: string,
  recs: ReadonlyArray<Rec>,
  content?: boolean
): void => {
  const paths = checkContentPaths(path, recs.map((rec) => rec.v))
  for (let index = 0; index < recs.length; index++) {
    shownIn(paths, recs[index]!, content === true)
  }
}

const shownIn = (paths: ChildPaths, rec: Rec, content: boolean): void => {
  const view = rec.v
  const kids = rec.kids
  if (kids === undefined || view._tag === "Outlet") return
  if (view._tag === "Child") {
    if (content && view.alive !== undefined) return
    checkFallbackPaths(paths, view, kids[0]!.v)
    shownIn(paths, kids[0]!, content)
  } else {for (let index = 0; index < kids.length; index++) {
      shownIn(paths, kids[index]!, content)
    }}
}

export const checkLayers = (
  inst: Instance,
  layers: ReadonlyArray<
    Pick<View.Element<any, any>, "eventOptions"> & {
      readonly owner?: View.Owner
    }
  >
): void => {
  const set = new Set<string>()
  for (const layer of layers) {
    const owner = layer.owner as Instance | undefined
    if (owner?.closed) {
      throw new Error(
        inst.path + ": a part of " + owner.path +
          " was applied outside its view"
      )
    }
    for (const event in layer.eventOptions) {
      const option = layer.eventOptions[event] as Readonly<
        Record<string, unknown>
      >
      for (const key in option) {
        if (key === "preventDefault" || option[key] === undefined) continue
        if (set.has(event + " " + key)) {
          throw new Error(
            inst.path + ": two owners set the " + key + " option of " + event +
              " on one element"
          )
        }
        set.add(event + " " + key)
      }
    }
  }
}

export const checkFallback = (
  path: string,
  view: View.Child<any, any>
): void => {
  if (view.fallback === undefined) {
    throw new Error(
      path + ": " + (view.component as { readonly key: string }).key +
        " isn't available, because a Layer above it is still building or failed. Pass `fallback`."
    )
  }
}

export const checkDeclarer = (inst: Instance, view: View.Outlet): void => {
  if (inst.parent === undefined) {
    throw new Error(
      inst.path + " places the slot " + view.name + ", and is a root"
    )
  }
}

interface Issuer {
  readonly inst: Instance
  readonly message: string | undefined
}

// The updates issuing Commands, innermost last, and what each made dirty.
let issuers: ReadonlyArray<Issuer> = []
const dirtiedBy = new WeakMap<Instance, ReadonlyArray<Issuer>>()

interface Drawing {
  readonly inst: Instance
  readonly by: ReadonlyArray<Issuer>
  readonly outer: Drawing | undefined
}

// The renders in progress that consume what made them dirty, innermost first.
let drawing: Drawing | undefined

export const issuing = (
  inst: Instance,
  message: string | undefined
): ReadonlyArray<Issuer> => {
  const outer = issuers
  issuers = [...outer, { inst, message }]
  return outer
}

export const issued = (outer: ReadonlyArray<Issuer>): void => {
  issuers = outer
}

/** Called before `inst` is marked dirty: an update owns its next render only if it made every mark. */
export const dirtied = (inst: Instance): void => {
  const by = inst.dirty
    ? dirtiedBy.get(inst)?.filter((issuer) => issuers.includes(issuer)) ?? []
    : issuers
  if (by.length > 0) dirtiedBy.set(inst, by)
  else dirtiedBy.delete(inst)
}

/** Starts the render of `inst`, which ends what made it dirty. */
export const drawStart = (inst: Instance): typeof drawing => {
  const outer = drawing
  const by = dirtiedBy.get(inst)
  if (by === undefined) return outer
  dirtiedBy.delete(inst)
  drawing = { inst, by, outer }
  return outer
}

export const drawEnd = (outer: typeof drawing): void => {
  drawing = outer
}

/** The render that closes `inst`, when an update of `inst` that issued Commands made it dirty. */
export const closedBy = (
  inst: Instance
):
  | { readonly path: string; readonly message: string | undefined }
  | undefined =>
{
  for (let at = drawing; at !== undefined; at = at.outer) {
    const issuer = at.by.find((by) => by.inst === inst)
    if (issuer !== undefined) {
      return { path: at.inst.path, message: issuer.message }
    }
  }
  return undefined
}
