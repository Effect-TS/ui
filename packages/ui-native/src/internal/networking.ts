import * as Base64 from "effect/encoding/Base64"
import * as Result from "effect/Result"

/**
 * A fake `Networking` native module that sends requests with `fetch` and
 * reports them as native does on `platform`: Android takes the request id
 * and needs a `content-type` for a body, iOS returns the id, and only a
 * `"text"` response with incremental updates streams. Undecodable text is
 * dropped on iOS and replaced on Android.
 *
 * @internal
 */
export const make = (
  ios: boolean,
  emit: (event: string, payload: ReadonlyArray<unknown>) => void,
  fetch: () => typeof globalThis.fetch
) => {
  // React Native's FormData lists its parts for native; Node's doesn't.
  ;(FormData.prototype as any).getParts ??= function(this: FormData) {
    return Array.from(this, ([fieldName, value]) => ({
      string: value,
      fieldName,
      headers: { "content-disposition": `form-data; name="${fieldName}"` }
    }))
  }
  const controllers = new Map<number, AbortController>()
  let nextId = 1
  // The controller is registered first, so a request can be aborted before
  // it starts, as iOS allows from its callback.
  const send = async (id: number, query: Query) => {
    const { method, url, headers, data, responseType } = query
    const controller = controllers.get(id)!
    const complete = (error: string | null) =>
      emit("didCompleteNetworkResponse", ios ? [id, error, false] : [id, error])
    try {
      controller.signal.throwIfAborted()
      const response = await fetch()(url, {
        method,
        headers,
        body: bodyOf(method, headers, data, ios),
        signal: controller.signal
      })
      emit("didReceiveNetworkResponse", [
        id,
        response.status,
        Object.fromEntries(response.headers),
        response.url
      ])
      if (responseType === "base64") {
        const bytes = new Uint8Array(await response.arrayBuffer())
        emit("didReceiveNetworkData", [id, Base64.encode(bytes)])
      } else if (query.incrementalUpdates && response.body) {
        let decoder = new TextDecoder("utf-8", { fatal: ios })
        let loaded = 0
        const total = Number(response.headers.get("content-length") ?? -1)
        for await (const bytes of response.body) {
          loaded += bytes.length
          let text: string
          try {
            text = decoder.decode(bytes, { stream: true })
          } catch {
            decoder = new TextDecoder("utf-8", { fatal: true })
            continue
          }
          if (text !== "") {
            emit("didReceiveNetworkIncrementalData", [id, text, loaded, total])
          }
        }
      } else {
        emit("didReceiveNetworkData", [id, await response.text()])
      }
      complete(null)
    } catch (error) {
      complete(
        controller.signal.aborted
          ? ios ? "cancelled" : "Canceled"
          : String((error as Error)?.message ?? error)
      )
    } finally {
      controllers.delete(id)
    }
  }
  const listeners = { addListener: () => {}, removeListeners: () => {} }
  const abortRequest = (id: number) => controllers.get(id)?.abort()
  return ios
    ? {
      ...listeners,
      abortRequest,
      sendRequest: (query: Query, callback: (id: number) => void) => {
        const id = nextId++
        queueMicrotask(() => {
          controllers.set(id, new AbortController())
          callback(id)
          send(id, query)
        })
      }
    }
    : {
      ...listeners,
      abortRequest,
      sendRequest: (
        method: string,
        url: string,
        id: number,
        headers: ReadonlyArray<readonly [string, string]>,
        data: Record<string, any>,
        responseType: string,
        incrementalUpdates: boolean
      ) => {
        controllers.set(id, new AbortController())
        send(id, {
          method,
          url,
          headers: Object.fromEntries(headers),
          data,
          responseType,
          incrementalUpdates
        })
      }
    }
}

interface Query {
  readonly method: string
  readonly url: string
  readonly headers: Record<string, string>
  readonly data: Record<string, any>
  readonly responseType: string
  readonly incrementalUpdates: boolean
}

const bodyOf = (
  method: string,
  headers: Record<string, string>,
  data: Record<string, any>,
  ios: boolean
): BodyInit | null => {
  if (/^(?:get|head)$/i.test(method)) return null
  if (data.formData !== undefined) {
    const form = new FormData()
    for (const part of data.formData) {
      if (typeof part.string !== "string") {
        throw new Error("The fake Networking module sends only text parts")
      }
      form.append(part.fieldName, part.string)
    }
    return form
  }
  if (data.string === undefined && data.base64 === undefined) return null
  if (
    !ios &&
    !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")
  ) {
    throw new Error("Payload is set but no content-type header specified")
  }
  return data.string ??
    (Result.getOrThrow(Base64.decode(data.base64)) as Uint8Array<ArrayBuffer>)
}
