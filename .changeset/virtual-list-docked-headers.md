---
"@effect/ui-native": patch
---

A vertical `VirtualList` whose `sticky` items are marked with `Animation.stickyHeader` keeps a docked header still on iOS and Android while rows around it are measured or grow, items are prepended or the list jumps, with measured or fixed sizes. The list keeps its rendered items where native laid them out and sizes its spacers in the same JS task, before native mounts the commit. The code that does it comes with `Animation.stickyHeader`, so a list that docks no headers doesn't bundle it. `Animation` gives a view whose graph native has not built yet its values at the current scroll offset, so a header mounted while docked shows docked in its first frame.
