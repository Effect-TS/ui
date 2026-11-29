---
"@effect/ui-kit": patch
---

`Dialog`, `AlertDialog`, `Drawer` and `Popover` put the dialog role, `aria-modal` and the labels on the popup, and the portal is a plain `<div>` (`portal(h.div)`) that fits what is laid out in it, so an open dialog is visible to Playwright and assistive technology even unstyled. The modal layer sits beneath the portal's other children, so an unstyled popup stays pressable.
