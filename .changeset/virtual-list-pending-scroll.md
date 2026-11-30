---
"@effect/ui-kit": patch
---

Fix `VirtualList` writing over a scroll when its layout changes before the scroll event fires. The viewport keeps the new position, and a `scrollTo` request made after the scroll is still held.
