---
"@effect/ui": patch
---

`TestHost.settle`, and so every Play step and end check, now fails with `ChildFailed` when a child fails with no `onFailure` or `fallback`. Take an expected failure with `TestHost.expectFailure(path)`.
