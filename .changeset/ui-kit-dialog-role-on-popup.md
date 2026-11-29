---
"@effect/ui-kit": patch
---

`Dialog`, `AlertDialog`, `Drawer` and `Popover` put the dialog role, `aria-modal` and the labels on the popup, and the portal is a plain `<div>` (`portal(h.div)`) as wide as the viewport and with no height, so an open dialog is visible to Playwright and assistive technology even unstyled, and the portal takes no presses. The modal layer sits beneath the portal's other children, so an unstyled popup stays pressable.
