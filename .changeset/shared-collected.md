---
"@effect/ui": minor
"@effect/ui-kit": patch
---

An owner whose `shares` has `collects` reads its readers' reports as `collected` in `shares`'s `value`, `p` and `$`, and `collects.onChange` is optional. A reader's report no longer has to round-trip through a message before the owner's `value` uses it, so an owner that renders straight from its readers stays in step with them.
