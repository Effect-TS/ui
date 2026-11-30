---
"@effect/ui-native": patch
---

Run on React Native 0.83 and later, including react-native-macos 0.83. `withEffectUi` falls back to the asset registry file of React Native before 0.87, adds a UTF-8 `TextDecoder` before 0.88, and pre-bundles the `--entry-file` of `react-native bundle --dev false`. `NativeVitest.plugin({ platform: "macos" })` loads react-native-macos in place of `react-native`. On macOS, `Animation.scroll` values follow `onScroll`, because react-native-macos sends no scroll events to animated nodes.
