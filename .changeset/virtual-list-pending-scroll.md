---
"@effect/ui-kit": patch
---

Fix `VirtualList` writing over a scroll whose event hasn't fired when its layout changes, and dropping a held `scrollTo` request at a fractional scroll position.
