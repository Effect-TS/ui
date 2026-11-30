---
"@effect/ui-native": patch
---

A `VirtualList` with `sticky` items marked with `Animation.stickyHeader` keeps a docked header still on iOS and Android while rows above it are measured, items are prepended or the list jumps. With measured items, the list keeps its rendered items where native laid them out, and sizes its spacers in the same JS task, before native mounts the commit. `Animation` gives a view whose graph native has not built yet its values at the current scroll offset, so a header mounted while docked shows docked in its first frame.
