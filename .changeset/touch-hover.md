---
"@effect/ui": minor
"@effect/ui-kit": patch
---

Replace the `mouseenter` and `mouseleave` events with `pointerenter` and `pointerleave`, which carry the `PointerPayload`, and remove `HoverPayload`. A touch tap no longer counts as hovering in the ui-kit components, so it can't pause toasts or switch a navigation menu's panel.
