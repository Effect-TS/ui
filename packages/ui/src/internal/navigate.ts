/**
 * The Push and Replace Commands for a route value, which `Router.ts` sets
 * when it loads. Route constructors issue them through this, so a bundle that
 * only prints routes doesn't carry the Command runner. A component that
 * issues one requires `Router.Push` or `Router.Replace`, whose Layers load
 * `Router.ts`.
 *
 * @internal
 */
export const navigate: {
  push?: (route: { readonly _tag: string }) => unknown
  replace?: (route: { readonly _tag: string }) => unknown
} = {}
