---
"@effect/ui": patch
---

Warn in development when the update that issued a Command unmounts its own instance before the run finishes, such as a row whose optimistic delete removes it. Renders driven by a `QueryChanged` now carry its `causedBy`, so the `CommandInterrupted` of such a run names the update.
