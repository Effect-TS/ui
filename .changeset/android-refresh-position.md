---
"@effect/ui-native": patch
---

Fix clearing an Android scroll view's `position` making its `RefreshControl` wrapper `absolute`: props a wrapper takes now fall back to the wrapped view's defaults.
