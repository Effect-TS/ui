---
"@effect/ui": patch
---

Keep a `#hash` cleared with `history.replaceState` outside the Router: a later navigation or `patchSearch` no longer writes the old fragment back.
