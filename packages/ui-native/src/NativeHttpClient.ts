/**
 * An `HttpClient` on React Native's `Networking` native module, whose
 * responses stream.
 *
 * **Details**
 *
 * React Native's `fetch` has no response body stream, so on a device
 * `FetchHttpClient` fails to read `response.stream`, as NDJSON RPC does,
 * with `EmptyBody`. `layer` sends requests to native directly, without
 * `fetch` or `XMLHttpRequest`, so an app that makes requests only through
 * `HttpClient` needs no `@effect/ui-native/networking`.
 *
 * Native streams a body only as text, so {@link ResponseType} picks how it
 * delivers one: `"text"`, the default, decodes it and streams it as it
 * arrives; `"binary"` delivers the exact bytes in one chunk once it
 * completes. In `"text"`, reading a body whose `content-type` is binary,
 * such as msgpack or an image, fails with a `DecodeError`.
 *
 * **Gotchas**
 *
 * - A request body stream is read whole before it is sent: native can't
 *   stream an upload.
 * - A request body is a string, bytes or React Native's `FormData`. Any
 *   other body, such as a `Blob`, fails with an `EncodeError`.
 * - A response body streams once: after `stream`, the other readers fail.
 * - `cookies` is always empty: native keeps them.
 * - `layer` installs `URL`, `URLSearchParams` and `AbortController` when
 *   they are missing, as `HttpClient` needs them.
 *
 * **Example** (NDJSON RPC over HTTP)
 *
 * ```ts
 * import { NativeHttpClient } from "@effect/ui-native"
 * import { Layer } from "effect"
 * import { RpcClient, RpcSerialization } from "effect/rpc"
 *
 * export const Protocol = RpcClient.layerProtocolHttp({
 *   url: "https://api.example.com/rpc"
 * }).pipe(Layer.provide([NativeHttpClient.layer, RpcSerialization.layerNdjson]))
 * ```
 *
 * @stability experimental
 * @since 0.1.0
 */
import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Base64 from "effect/encoding/Base64"
import * as Cookies from "effect/http/Cookies"
import * as Headers from "effect/http/Headers"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientError from "effect/http/HttpClientError"
import type * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as HttpClientResponse from "effect/http/HttpClientResponse"
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage"
import * as UrlParams from "effect/http/UrlParams"
import * as Inspectable from "effect/Inspectable"
import type * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import { pipeArguments } from "effect/Pipeable"
import * as Queue from "effect/Queue"
import * as Result from "effect/Result"
import type * as Schema from "effect/Schema"
import type * as Socket from "effect/socket/Socket"
import * as Stream from "effect/Stream"
import { URL, URLSearchParams } from "react-native/Libraries/Blob/URL"
import { perDevice } from "./kit/internal/device.ts"
import * as Native from "./Native.ts"

/**
 * How native delivers a response body: `"text"` decodes it and streams it
 * as it arrives, `"binary"` delivers the exact bytes once it completes.
 * Read when a request is sent, so it can be set for one request.
 *
 * @stability experimental
 * @category references
 * @since 0.1.0
 */
export const ResponseType: Context.Reference<"text" | "binary"> = Context
  .Reference<"text" | "binary">(
    "@effect/ui-native/NativeHttpClient/ResponseType",
    { defaultValue: () => "text" }
  )

/** What native has sent for a request, and who is waiting on it. */
class Exchange {
  readonly chunks: Array<string> = []
  /** `undefined` while it loads, `null` once complete, else native's error. */
  error: string | null | undefined = undefined
  streamed = false
  readonly listeners = new Set<() => void>()
  onResponse:
    | ((
      status: number,
      headers: Record<string, string> | null,
      url: string | null
    ) => void)
    | undefined = undefined

  notify() {
    for (const listener of this.listeners) listener()
  }

  end(error: string | null) {
    if (this.error !== undefined) return
    this.error = error
    this.notify()
  }
}

// One set of listeners per device, dispatching by request id.
const exchangesOf = perDevice((device) => {
  const exchanges = new Map<number, Exchange>()
  const on = (
    event: string,
    f: (exchange: Exchange, payload: Array<any>) => void
  ) =>
    device.on(event, (payload: Array<any>) => {
      const exchange = exchanges.get(payload[0])
      if (exchange !== undefined) f(exchange, payload)
    })
  on(
    "didReceiveNetworkResponse",
    (exchange, [, status, headers, url]) =>
      exchange.onResponse?.(status, headers, url)
  )
  const data = (exchange: Exchange, [, chunk]: Array<any>) => {
    exchange.chunks.push(chunk)
    exchange.notify()
  }
  on("didReceiveNetworkData", data)
  on("didReceiveNetworkIncrementalData", data)
  on("didCompleteNetworkResponse", (exchange, [id, error]) => {
    exchanges.delete(id)
    exchange.end(error ?? null)
  })
  return exchanges
})

// Android takes the id from JS. React Native's own XMLHttpRequest counts up
// from 1, so these start where it won't reach.
let nextId = 0x40000000

/**
 * A request body as native reads it, as React Native's `convertRequestBody`,
 * or `undefined` when native can't send it.
 */
const convert = (body: any): object | undefined =>
  body == null
    ? {}
    : typeof body === "string"
    ? { string: body }
    : body instanceof ArrayBuffer || ArrayBuffer.isView(body)
    ? {
      base64: Base64.encode(
        ArrayBuffer.isView(body)
          ? new Uint8Array(body.buffer, body.byteOffset, body.byteLength)
          : new Uint8Array(body)
      )
    }
    : typeof body.getParts === "function"
    ? { formData: body.getParts() }
    : typeof FormData !== "undefined" && body instanceof FormData
    ? partsOf(body)
    : undefined

// A FormData without React Native's `getParts`, as in tests. Native sends a
// file part only from a `uri`, which a standard FormData can't hold.
const partsOf = (form: FormData): object | undefined => {
  const formData = []
  for (const [fieldName, value] of form) {
    if (typeof value !== "string") return undefined
    formData.push({
      string: value,
      fieldName,
      headers: { "content-disposition": `form-data; name="${fieldName}"` }
    })
  }
  return { formData }
}

const bodyOf = (
  request: HttpClientRequest.HttpClientRequest
): Effect.Effect<any, HttpClientError.HttpClientError> => {
  const body = request.body
  const encodeError = (
    options: { readonly description: string } | { readonly cause: unknown }
  ) =>
    new HttpClientError.HttpClientError({
      reason: new HttpClientError.EncodeError({ request, ...options })
    })
  if (body._tag === "Stream") {
    return Effect.mapBoth(Stream.mkUint8Array(body.stream), {
      onFailure: (cause) => encodeError({ cause }),
      onSuccess: convert
    })
  }
  const data = convert(
    body._tag === "Empty"
      ? undefined
      : body._tag === "FormData"
      ? body.formData
      : body.body
  )
  return data
    ? Effect.succeed(data)
    : Effect.fail(encodeError({
      description:
        "React Native's Networking module can't send this body: send a string, bytes, or React Native's FormData"
    }))
}

const client = HttpClient.make((request, url, signal, fiber) => {
  const transportError = (cause: unknown) =>
    new HttpClientError.HttpClientError({
      reason: new HttpClientError.TransportError({ request, cause })
    })
  // Fails once the request's scope closes, which may be before it is sent.
  const aborted = Effect.callback<never, HttpClientError.HttpClientError>(
    (resume) => {
      const onAbort = () => resume(Effect.fail(transportError(signal.reason)))
      if (signal.aborted) return onAbort()
      signal.addEventListener("abort", onAbort)
      return Effect.sync(() => signal.removeEventListener("abort", onAbort))
    }
  )
  if (signal.aborted) return aborted
  const body = request.body._tag === "Stream"
    ? Effect.raceFirst(bodyOf(request), aborted)
    : bodyOf(request)
  return Effect.flatMap(body, (data) =>
    Effect.callback<
      HttpClientResponse.HttpClientResponse,
      HttpClientError.HttpClientError
    >((resume) => {
      const fail = (cause: unknown) =>
        resume(Effect.fail(transportError(cause)))
      if (signal.aborted) return fail(signal.reason)
      const device = fiber.getRef(Native.Device)
      const networking = device.module("Networking")
      if (networking === undefined) {
        return fail("React Native's Networking module isn't available")
      }
      const exchanges = exchangesOf(device)
      const binary = fiber.getRef(ResponseType) === "binary"
      const exchange = new Exchange()
      let id: number | undefined
      const abort = () => {
        if (id === undefined || exchange.error !== undefined) return
        exchanges.delete(id)
        networking.abortRequest(id)
        exchange.end("aborted")
      }
      const failed = () => fail(exchange.error)
      exchange.listeners.add(failed)
      exchange.onResponse = (status, headers, responseURL) => {
        exchange.onResponse = undefined
        exchange.listeners.delete(failed)
        resume(Effect.succeed(
          new Response(
            request,
            status,
            Headers.fromInput(headers ?? {}),
            responseURL || url.href.split("#")[0],
            exchange,
            binary
          )
        ))
      }
      const started = (requestId: number) => {
        id = requestId
        exchanges.set(requestId, exchange)
        // iOS gives the id after the request is sent; it may be aborted since.
        if (signal.aborted) abort()
      }
      signal.addEventListener("abort", abort, { once: true })
      const devToolsRequestId = (globalThis as any).__NETWORK_REPORTER__
        ?.createDevToolsRequestId()
      const responseType = binary ? "base64" : "text"
      if (device.os === "android") {
        if (data.formData) {
          data = {
            ...data,
            formData: data.formData.map((part: any) => ({
              ...part,
              headers: Object.entries(part.headers)
            }))
          }
        }
        started(nextId++)
        networking.sendRequest(
          request.method,
          url.href,
          id,
          Object.entries(request.headers),
          { ...data, devToolsRequestId },
          responseType,
          !binary,
          0,
          true
        )
      } else {
        networking.sendRequest({
          method: request.method,
          url: url.href,
          data,
          headers: { ...request.headers },
          responseType,
          incrementalUpdates: !binary,
          timeout: 0,
          withCredentials: true,
          unstable_devToolsRequestId: devToolsRequestId
        }, started)
      }
    }))
})

// Native decodes these as text badly: iOS drops them, Android garbles them.
const binaryType =
  /^(?:image|audio|video|font)\/|^application\/(?:octet-stream|(?:x-)?msgpack|(?:x-)?protobuf|pdf|zip|gzip|wasm)\b/i

let encoder: TextEncoder | undefined

class Response extends Inspectable.Class
  implements HttpClientResponse.HttpClientResponse
{
  readonly [HttpIncomingMessage.TypeId]: typeof HttpIncomingMessage.TypeId =
    HttpIncomingMessage.TypeId
  readonly [HttpClientResponse.TypeId]: typeof HttpClientResponse.TypeId =
    HttpClientResponse.TypeId
  readonly cookies: Cookies.Cookies = Cookies.empty
  readonly remoteAddress: Option.Option<string> = Option.none()
  readonly request: HttpClientRequest.HttpClientRequest
  readonly status: number
  readonly headers: Headers.Headers
  readonly url: string
  private readonly exchange: Exchange
  private readonly binary: boolean

  constructor(
    request: HttpClientRequest.HttpClientRequest,
    status: number,
    headers: Headers.Headers,
    url: string,
    exchange: Exchange,
    binary: boolean
  ) {
    super()
    this.request = request
    this.status = status
    this.headers = headers
    this.url = url
    this.exchange = exchange
    this.binary = binary
  }

  private decodeError(
    description: string,
    cause?: unknown
  ): HttpClientError.HttpClientError {
    return new HttpClientError.HttpClientError({
      reason: new HttpClientError.DecodeError({
        request: this.request,
        response: this,
        description,
        cause
      })
    })
  }

  /** Why the body can't be read, if it can't. */
  private unreadable(): HttpClientError.HttpClientError | undefined {
    const type = this.headers["content-type"]
    if (!this.binary && type !== undefined && binaryType.test(type)) {
      return this.decodeError(
        `A ${type} body can't be read as text: set NativeHttpClient.ResponseType to "binary"`
      )
    }
    if (this.exchange.streamed) {
      return this.decodeError("The body was already read as a stream")
    }
    const error = this.exchange.error
    if (error) return this.decodeError(`The response failed: ${error}`, error)
  }

  private bytes(chunk: string): Result.Result<Uint8Array, unknown> {
    return this.binary
      ? Base64.decode(chunk)
      : Result.succeed((encoder ??= new TextEncoder()).encode(chunk))
  }

  /** The whole body, as native sent it. */
  private get loaded(): Effect.Effect<string, HttpClientError.HttpClientError> {
    return Effect.callback((resume) => {
      const exchange = this.exchange
      const done = () => {
        const error = this.unreadable()
        if (error) return resume(Effect.fail(error))
        if (exchange.error === undefined) return
        // Kept joined, for the next read.
        const body = exchange.chunks.splice(0).join("")
        exchange.chunks.push(body)
        resume(Effect.succeed(body))
      }
      exchange.listeners.add(done)
      done()
      return Effect.sync(() => exchange.listeners.delete(done))
    })
  }

  get stream(): Stream.Stream<Uint8Array, HttpClientError.HttpClientError> {
    return Stream.callback<Uint8Array, HttpClientError.HttpClientError>(
      (queue) =>
        Effect.acquireRelease(
          Effect.sync(() => {
            const exchange = this.exchange
            const fail = (error: HttpClientError.HttpClientError) => {
              Queue.failCauseUnsafe(queue, Cause.fail(error))
            }
            const unreadable = this.unreadable()
            if (unreadable) return fail(unreadable)
            exchange.streamed = true
            const flush = () => {
              // Taken rather than kept, so a long-lived stream doesn't grow.
              for (const chunk of exchange.chunks.splice(0)) {
                if (chunk === "") continue
                const bytes = this.bytes(chunk)
                if (Result.isFailure(bytes)) {
                  return fail(
                    this.decodeError(
                      "Native sent invalid base64",
                      bytes.failure
                    )
                  )
                }
                Queue.offerUnsafe(queue, bytes.success)
              }
              if (exchange.error === null) Queue.endUnsafe(queue)
              else if (exchange.error !== undefined) {
                fail(
                  this.decodeError(
                    `The response failed: ${exchange.error}`,
                    exchange.error
                  )
                )
              }
            }
            exchange.listeners.add(flush)
            flush()
            return flush
          }),
          (flush) =>
            Effect.sync(() => flush && this.exchange.listeners.delete(flush))
        )
    )
  }

  get text(): Effect.Effect<string, HttpClientError.HttpClientError> {
    return this.binary
      ? Effect.map(
        this.arrayBuffer,
        (buffer) => new TextDecoder().decode(buffer)
      )
      : this.loaded
  }

  get arrayBuffer(): Effect.Effect<
    ArrayBuffer,
    HttpClientError.HttpClientError
  > {
    return Effect.flatMap(this.loaded, (body) => {
      const bytes = this.bytes(body)
      return Result.isFailure(bytes)
        ? Effect.fail(
          this.decodeError("Native sent invalid base64", bytes.failure)
        )
        : Effect.succeed(bytes.success.buffer as ArrayBuffer)
    })
  }

  get json(): Effect.Effect<Schema.Json, HttpClientError.HttpClientError> {
    return Effect.flatMap(this.text, (text) =>
      Effect.try({
        try: () => text === "" ? null : JSON.parse(text),
        catch: (cause) => this.decodeError("The body isn't JSON", cause)
      }))
  }

  get urlParamsBody(): Effect.Effect<
    UrlParams.UrlParams,
    HttpClientError.HttpClientError
  > {
    return Effect.map(
      this.text,
      (text) => UrlParams.fromInput(new URLSearchParams(text))
    )
  }

  get formData(): Effect.Effect<FormData, HttpClientError.HttpClientError> {
    return Effect.fail(
      this.decodeError("React Native can't read a multipart body")
    )
  }

  get upgrade(): Effect.Effect<Socket.Socket, HttpClientError.HttpClientError> {
    return Effect.fail(
      new HttpClientError.HttpClientError({
        reason: new HttpClientError.StatusCodeError({
          request: this.request,
          response: this,
          description:
            "React Native can't hand over the connection of an HTTP upgrade"
        })
      })
    )
  }

  toJSON(): unknown {
    return HttpIncomingMessage.inspect(this, {
      _id: "HttpClientResponse",
      request: this.request.toJSON(),
      status: this.status
    })
  }

  pipe() {
    return pipeArguments(this, arguments)
  }
}

// A minimal AbortController: React Native's is reachable only through
// `setUpXHR`, which bundles its whole networking stack.
class Signal {
  aborted = false
  reason: unknown = undefined
  onabort: ((event: object) => void) | null = null
  listeners: Array<(event: object) => void> = []
  addEventListener(type: string, listener: (event: object) => void) {
    if (type === "abort") this.listeners.push(listener)
  }
  removeEventListener(type: string, listener: (event: object) => void) {
    const index = this.listeners.indexOf(listener)
    if (type === "abort" && index !== -1) this.listeners.splice(index, 1)
  }
  throwIfAborted() {
    if (this.aborted) throw this.reason
  }
}

class Controller {
  readonly signal = new Signal()
  abort(reason?: unknown) {
    const signal = this.signal
    if (signal.aborted) return
    signal.aborted = true
    signal.reason = reason ?? Object.assign(
      new Error("This operation was aborted"),
      { name: "AbortError" }
    )
    const event = { type: "abort", target: signal }
    signal.onabort?.(event)
    for (const listener of signal.listeners.splice(0)) listener(event)
  }
}

/**
 * Provides `HttpClient` on React Native's `Networking` native module. It
 * installs `URL`, `URLSearchParams` and `AbortController` when they are
 * missing, such as when the app doesn't import
 * `@effect/ui-native/networking`.
 *
 * @stability experimental
 * @category layers
 * @since 0.1.0
 */
export const layer: Layer.Layer<HttpClient.HttpClient> = HttpClient
  .layerMergedContext(Effect.sync(() => {
    const global = globalThis as any
    global.URL ??= URL
    global.URLSearchParams ??= URLSearchParams
    global.AbortController ??= Controller
    return client
  }))
