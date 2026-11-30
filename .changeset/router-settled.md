---
"@effect/ui": minor
"@effect/ui-native": minor
---

Add `Router.settled`, a stream of settled navigations that now includes the initial page load, so apps can end a span per page load and navigation. `NativeRouter` and `RouterStack` drop their `onSettled` option in favour of it.
