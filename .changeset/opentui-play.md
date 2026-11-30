---
"@effect/ui-opentui": minor
---

Add `OpenTuiPlay`, interaction tests for OpenTUI apps on `TestHost` with no native library. It keeps the focused element as the terminal does, sends a key to the global listeners and then to the focused element, and has `click`, `pressKey`, `type`, `paste`, `resize`, `scroll` and `select` steps, with `toHaveValue`, `toHaveSelectedIndex` and `toBeFocused` assertions.
