---
"@effect/ui-kit": patch
---

`Dialog`, `AlertDialog`, `Drawer` and `Popover` put the dialog role, `aria-modal` and the labels on the popup, and the portal is a plain `<div>` (`portal(h.div)`), so the dialog's accessible bounds are the popup's and Playwright sees an open dialog as visible.
