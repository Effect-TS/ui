---
"@effect/ui": patch
---

Add `TestHtmlHost`, a fake `Html.Host` that tracks focus on `TestHost`. `HtmlPlay` uses it, so `click`, `focus`, `blur` and `HtmlCommand.focus` move focus and send focus events, `press(key)` replaces `keydown("document", key)`, and `expect(locator).toBeFocused()` checks where focus is.
