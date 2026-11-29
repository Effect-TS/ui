---
"@effect/ui": patch
---

Add pipe support to `Locator.inside`: `pipe(button, Locator.inside(form))` matches buttons inside forms, equivalent to `Locator.inside(form, button)`.
