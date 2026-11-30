---
"@effect/ui": minor
"@effect/ui-native": minor
---

`Router.blocked(key, f)` sends each navigation the block stops to the app as `f(attempt)`, and `Router.Retry` runs it once the user confirms, so an app can show its own "Leave without saving?" dialog.
