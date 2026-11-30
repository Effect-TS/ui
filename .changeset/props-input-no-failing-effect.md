---
"@effect/ui": patch
"@effect/ui-native": patch
"@effect/ui-opentui": patch
---

Mount entry points no longer accept a failing Effect as plain props when a component's props are `{}`, `object`, `any` or `unknown`. The new `Component.PropsInput` type keeps an Effect from passing as plain props.
