---
"@effect/ui": patch
---

Locators are now `Pipeable`, with pipe forms `Locator.inside(container)` and `Locator.and(that)`, so `button.pipe(Locator.inside(form))` is `Locator.inside(form, button)`. Build custom locators with the new `Locator.make(description, all)`, since a plain `{ description, all }` object no longer has `pipe`.
