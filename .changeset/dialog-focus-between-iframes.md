---
"@effect/ui-kit": patch
---

A modal `Dialog`, `AlertDialog` or `Drawer` now takes back focus that a script moves from an iframe in its popup into an iframe behind it. Keys typed after that went to the background iframe before.
