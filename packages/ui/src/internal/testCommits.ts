/**
 * The commit subscription of the host each `TestHost` container renders
 * on, so a test double can react to every commit of an element's tree.
 *
 * @internal
 */
export const onCommit = new WeakMap<
  object,
  (listener: () => void) => () => void
>()
