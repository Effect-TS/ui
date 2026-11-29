---
"@effect/ui": patch
---

`HtmlLocator` now treats content hidden by the `hidden` property as hidden, as browsers do, so role queries and accessible names skip it on `TestHost` and scene trees.
