---
"@effect/ui": patch
---

`HtmlPlay.press(key)` presses a key as a user does: `keydown` goes to the focused element, then to the document's listeners, and the step settles without advancing `TestClock`. With `TestGlobalEvents.layer`, every root sharing it gets the key.
