---
"@effect/ui": minor
---

Add `keepAlive: true` to `Component.define`: calling the component with `h` becomes a type error, so every caller must write it inside `h.keepAlive` and keep it.
