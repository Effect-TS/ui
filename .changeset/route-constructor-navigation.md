---
"@effect/ui": minor
---

Each route constructor now has `href`, which takes the constructor's argument and prints a link: `AppRoute.Person.href({ params: { id: 1 } })`. `Router.navigable(AppRoute)` wraps a union so its constructors also have `push` and `replace`, as `AppNavigation.Person.push({ params: { id: 1 } })`.
