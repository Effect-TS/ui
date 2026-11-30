---
"@effect/ui": patch
---

A render caused by a query change now carries that change's `causedBy`, so the `Unmounted` and `CommandInterrupted` entries of a row removed by an optimistic patch name the update that issued it.
