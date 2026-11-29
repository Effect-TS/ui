---
"@effect/ui": patch
---

`Command.make` now names the services its body can't use and points to `Command.Service`, instead of reporting an unrelated `stream` or framework-service error.
