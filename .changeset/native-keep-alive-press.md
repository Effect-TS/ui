---
"@effect/ui-native": patch
---

Fix presses on a kept-alive native child after it returns: `NativeHost` now recreates a view that a commit left out, since Fabric stops sending it events.
