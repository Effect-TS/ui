---
"@effect/ui": patch
---

An event inside an element rendered by a nested root, such as a `BrowserHost.defineElement` element, now reaches only the nested root's handler. Before, an enclosing root with a handler for the same event could deliver it again.
