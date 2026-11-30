---
"@effect/ui-native": patch
---

Run on React Native 0.83 and later, including react-native-macos 0.83. On React Native before 0.88, `withEffectUi` resolves `react-native/asset-registry` to the file those versions have and adds a UTF-8 `TextDecoder`. It also pre-bundles the release builds that `react-native bundle --dev false` makes.
