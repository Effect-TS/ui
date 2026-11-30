---
"@effect/ui": patch
---

`HtmlPlay.press(key)` presses a key as a user does: `keydown` goes to the document's capture listeners, then to the focused element, then to the document's other listeners, and the step settles without advancing `TestClock`. With `TestGlobalEvents.layer`, every root sharing it gets the key.
