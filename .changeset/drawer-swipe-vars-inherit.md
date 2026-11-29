---
"@effect/ui-kit": patch
---

Stop `Drawer` swipes from restyling the whole page: the swipe movement and progress variables no longer inherit, so descendants of the popup, backdrop and indent read them through an alias on the part.
