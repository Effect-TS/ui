---
"@effect/ui": patch
---

A query's or a read's `onChange` can return `undefined` to send no message, so `update` doesn't run and no `Update` is logged.
