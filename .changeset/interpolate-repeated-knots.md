---
"@effect/ui-native": patch
---

Fix `Animation.interpolate` committing `NaN` at a repeated input knot: like React Native, it now steps to the lower output at the knot and the upper one above it.
