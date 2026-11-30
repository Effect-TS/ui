---
"@effect/ui-kit": patch
---

`Dialog`, `AlertDialog`, `Drawer`, `Menu`, `Select` and `Combobox` keep their popup when `modal` changes while open. The popup was rebuilt before, which lost its focus and what was typed into it.
