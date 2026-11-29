---
"@effect/ui": minor
"@effect/ui-opentui": minor
---

`Renderer.Host.createElement` now receives the element's props, so a host can build nodes whose options are fixed at construction. OpenTUI passes them to custom `renderables` constructors.
