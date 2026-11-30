---
"@effect/ui": patch
---

Warn in development when an issuing update unmounts its own Command owner before the run starts, such as an optimistic row delete. Preserve a query-driven render's `causedBy` through unmount and interruption when its query origin is unambiguous, while giving model and prop changes precedence.
