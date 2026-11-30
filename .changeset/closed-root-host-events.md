---
"@effect/ui-kit": patch
---

Components mounted in a closed shadow root now handle a press or focus aimed at the shadow host itself, so a press on the host closes a dismissible `Dialog` or popover, as it does in an open root.
