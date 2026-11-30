import { RouterStack } from "@effect/ui"
import { OpenTuiTest } from "@effect/ui-opentui/testing"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { App } from "./App.ts"
import { AppRoute } from "./routes.ts"

describe("routing TUI", () => {
  it.effect("opens an issue on Enter, goes back on Esc to the row it left, and quits on Esc", () =>
    Effect.gen(function*() {
      const app = yield* OpenTuiTest.mount(App, RouterStack.props(AppRoute), {
        width: 70,
        height: 12
      })
      expect(app.titles.at(-1)).toBe("Issues")

      yield* app.pressArrow("down")
      yield* app.pressEnter
      expect(app.captureFrame()).toContain("Searching 10k rows")
      expect(app.titles.at(-1)).toBe("Issue #2")

      yield* app.pressEscape
      expect(app.captureFrame()).toContain("#1 Crash on start")
      expect(app.titles.at(-1)).toBe("Issues")

      // The list kept its row: Enter opens #2 again.
      yield* app.pressEnter
      expect(app.titles.at(-1)).toBe("Issue #2")

      yield* app.pressEscape
      yield* app.pressEscape
      expect(app.setup.renderer.isDestroyed).toBe(true)
    }).pipe(Effect.provide(RouterStack.layer({ routes: AppRoute }))))

  it.effect("starts on the URL it's given", () =>
    Effect.gen(function*() {
      const app = yield* OpenTuiTest.mount(App, RouterStack.props(AppRoute), {
        width: 70,
        height: 12
      })
      expect(app.captureFrame()).toContain("Resize flicker")
    }).pipe(
      Effect.provide(RouterStack.layer({ routes: AppRoute, url: "/issues/3" }))
    ))
})
