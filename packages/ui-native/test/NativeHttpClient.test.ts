import * as NativeHttpClient from "@effect/ui-native/NativeHttpClient"
import { TestDevice } from "@effect/ui-native/testing"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as Layer from "effect/Layer"
import * as Stream from "effect/Stream"
import { assert, describe, it } from "vitest"

const run = <A, E>(
  platform: TestDevice.Platform,
  fetch: typeof globalThis.fetch,
  test: (client: HttpClient.HttpClient) => Effect.Effect<A, E>
) =>
  Effect.runPromise(
    Effect.gen(function*() {
      ;(yield* TestDevice.TestDevice).setFetch(fetch)
      return yield* test(yield* HttpClient.HttpClient)
    }).pipe(
      Effect.provide(
        Layer.merge(NativeHttpClient.layer, TestDevice.layer(platform))
      )
    )
  )

describe("NativeHttpClient", () => {
  it.each(["android", "ios"] as const)(
    "on %s, streams a text body as it arrives and aborts the request once the stream stops",
    async (platform) => {
      let body!: ReadableStreamDefaultController<Uint8Array>
      let signal!: AbortSignal
      await run(platform, async (_url, init) => {
        signal = init!.signal!
        return new Response(
          new ReadableStream({
            start: (controller) => void (body = controller)
          })
        )
      }, (client) =>
        Effect.gen(function*() {
          const response = yield* client.get("https://api.test/rpc")
          const first = yield* response.stream.pipe(
            Stream.decodeText,
            Stream.take(1),
            Stream.runCollect,
            Effect.forkChild
          )
          body.enqueue(new TextEncoder().encode("{\"id\":1}\n"))
          assert.deepStrictEqual(yield* Fiber.join(first), ["{\"id\":1}\n"])
          assert.isTrue(signal.aborted)
        }))
    }
  )

  it("reads whole bodies, as text or as exact bytes, and sends request bodies", async () => {
    const bytes = new Uint8Array([0xff, 0, 1])
    await run("android", async (url, init) => {
      switch (new URL(url as string).pathname) {
        case "/echo":
          return new Response(init!.body)
        case "/bytes":
          return new Response(bytes, {
            headers: { "content-type": "application/octet-stream" }
          })
        default:
          throw new Error("offline")
      }
    }, (client) =>
      Effect.gen(function*() {
        const echo = (request: HttpClientRequest.HttpClientRequest) =>
          Effect.flatMap(client.execute(request), (response) => response.json)
        assert.deepStrictEqual(
          yield* echo(
            HttpClientRequest.post("https://api.test/echo").pipe(
              HttpClientRequest.bodyJsonUnsafe({ a: 1 })
            )
          ),
          { a: 1 }
        )
        assert.deepStrictEqual(
          yield* echo(
            HttpClientRequest.post("https://api.test/echo").pipe(
              HttpClientRequest.bodyUint8Array(new TextEncoder().encode("[2]"))
            )
          ),
          [2]
        )

        const get = (path: string) =>
          Effect.flatMap(
            client.get(`https://api.test${path}`),
            (response) => response.arrayBuffer
          )
        assert.deepStrictEqual(
          new Uint8Array(
            yield* get("/bytes").pipe(
              Effect.provideService(NativeHttpClient.ResponseType, "binary")
            )
          ),
          bytes
        )
        assert.strictEqual(
          (yield* Effect.flip(get("/bytes"))).reason._tag,
          "DecodeError"
        )
        assert.strictEqual(
          (yield* Effect.flip(get("/offline"))).reason._tag,
          "TransportError"
        )
      }))
  })
})
