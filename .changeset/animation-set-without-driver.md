---
"@effect/ui-native": patch
---

Without a native driver, a render that leaves an `Animation.style` target unchanged no longer resets what `Animation.set` shows, and a transitioned `Animation.set` makes its values the targets, as with the driver.
