---
"@effect/ui-native": patch
---

`TestDevice.layer` now provides a fake `Native.Host`, so Play tests can run Commands that measure, scroll or focus a view. Stub measurements with `setMeasure` and read view commands from `log()`.
