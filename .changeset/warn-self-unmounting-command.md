---
"@effect/ui": patch
---

Warn in development when a Command never starts because the update that issued it unmounted its own instance, such as a row whose optimistic delete removes it. Renders driven by a `QueryChanged` now carry its `causedBy`, so the `CommandInterrupted` of such a run names the update.
