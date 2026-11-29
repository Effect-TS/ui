---
"@effect/ui": minor
---

Each route constructor now has `href`, `push` and `replace`, which take the constructor's argument: `AppRoute.Person.href({ params: { id: 1 } })` prints a link and `AppRoute.Person.push({ params: { id: 1 } })` navigates, with no union or route value to pass.
