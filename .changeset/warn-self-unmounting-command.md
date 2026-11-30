---
"@effect/ui": patch
---

Warn in development when the update that issued a Command unmounts its own instance before the run starts, such as a row whose optimistic delete removes it. A render driven by a `QueryChanged` now carries its `causedBy` when no update or other query change has named it, so the `CommandInterrupted` of such a run names the update.
