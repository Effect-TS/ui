import * as DevToolsHeadless from "@effect/ui-devtools/DevToolsHeadless"
import * as Control from "@effect/ui-devtools/internal/control"
import { assert, describe, it } from "@effect/vitest"

// Bare JavaScriptCore contexts have no WHATWG `URL` global.
const withoutUrl = <A>(f: () => A): A => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "URL")!
  Reflect.deleteProperty(globalThis, "URL")
  try {
    return f()
  } finally {
    Object.defineProperty(globalThis, "URL", descriptor)
  }
}

describe("DevToolsHeadless", () => {
  it("resolves socket URLs without the URL global", () =>
    withoutUrl(() => {
      DevToolsHeadless.layer({ server: "http://127.0.0.1:4774" })
      assert.deepStrictEqual(
        [
          "http://127.0.0.1:4774",
          "https://devtools.test/",
          "http://devtools.test/base/path?query#fragment",
          "ws://devtools.test:4774/",
          "wss://devtools.test"
        ].map((server) => Control.socketUrl(server, "/log")),
        [
          "ws://127.0.0.1:4774/log",
          "wss://devtools.test/log",
          "ws://devtools.test/log",
          "ws://devtools.test:4774/log",
          "wss://devtools.test/log"
        ]
      )
      assert.throws(() => Control.socketUrl("http://", "/log"))
    }))
})
