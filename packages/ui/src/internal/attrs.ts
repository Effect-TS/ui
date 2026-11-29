/**
 * Attribute reads shared by locators and scene matchers.
 *
 * @internal
 */
import type * as Locator from "../testing/Locator.ts"

/**
 * An own attribute, so names like `constructor` don't read the prototype.
 *
 * @internal
 */
export const own = (values: Locator.Node["attrs"], name: string) =>
  values !== undefined && Object.hasOwn(values, name) ? values[name] : undefined

/**
 * A fresh RegExp per test, so `g` and `y` flags keep no `lastIndex`.
 *
 * @internal
 */
export const matches = (value: string, expected: string | RegExp): boolean =>
  typeof expected === "string"
    ? value === expected
    : new RegExp(expected).test(value)
