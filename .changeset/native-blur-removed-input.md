---
"@effect/ui-native": patch
---

Removing or keeping alive a focused `input` now blurs it first, as React Native's `TextInput` does, so the keyboard hides and `Keyboard.dismiss` no longer gets stuck on a view that is gone.
