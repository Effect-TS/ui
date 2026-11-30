---
"@effect/ui": patch
---

Warn in development when the update that issued a Command unmounts its own instance and interrupts the run, such as a row whose optimistic delete removes it. A render driven by a `QueryChanged` now carries its `causedBy` when no update has named it, so the `CommandInterrupted` of such a run names the update.
