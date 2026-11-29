---
"@effect/ui": patch
---

`Locator.inside(container)` returns a function that takes the locator to scope, so `pipe(button, Locator.inside(form))` works.
