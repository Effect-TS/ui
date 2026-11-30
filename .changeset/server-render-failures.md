---
"@effect/ui": minor
---

Server renders now list the instances that failed: `HtmlServer.Rendered` and `Renderer.Prerendered` have a `failures` array, so a handler or test can tell a view defect from an intentional deferral. `HtmlServerHttp.layerHttp`'s `status` callback now takes `(route, rendered)` instead of `(route, model)`. `MessageLog.FailedIn` now lists `"event"`, which handler failures report, in place of the unused `"content"` and `"domEvent"`.
