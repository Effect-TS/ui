---
"@effect/ui-native": patch
---

Fix presses on a kept-alive native child after it returns: `NativeHost` now gives the returning view a fresh tag, since Fabric stops sending events to a view a commit left out.
