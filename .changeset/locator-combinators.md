---
"@effect/ui": minor
---

Add `Locator.className`, `Locator.and` and `Locator.not`, and let `Locator.attr` match a RegExp, so CSS selectors such as `li.row:not(.selected) button` translate to locators. `Locator.attr` no longer matches inherited object properties such as `constructor`.
