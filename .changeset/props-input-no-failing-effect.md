---
"@effect/ui": patch
"@effect/ui-native": patch
"@effect/ui-opentui": patch
---

Mount entry points no longer accept a failing Effect as a no-props component's props. The new `Component.PropsInput` type keeps an Effect from passing as plain props.
