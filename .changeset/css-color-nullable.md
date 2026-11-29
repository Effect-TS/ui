---
"@effect/ui-native": patch
---

`Css.color` is now typed `Native.ProcessedColor | null | undefined`, matching what React Native returns for colours it can't process, such as `oklch()`.
