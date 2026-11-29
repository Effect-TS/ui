// @vitest-environment happy-dom
/**
 * EXPERIMENT (EFF-4746): what HTML reaches the client while one section is
 * held behind a gate, with the current renderer and a streaming prototype.
 */
import { Router } from "@effect/ui"
import { Html, HtmlHydrate, HtmlServer } from "@effect/ui/html"
import { layerHttp } from "@effect/ui/html/HtmlServerHttp"
import { assert, describe, it } from "@effect/vitest"
import { Context, Deferred, Effect, Layer, Queue, Stream } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"
import * as server from "../../src/html/internal/server.ts"
import * as markers from "../../src/html/internal/markers.ts"
import * as runtime from "../../src/internal/runtime.ts"
import { App, AppRoute, People } from "./fixtures/routed.ts"

const gated = () => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  let calls = 0
  const layer = Layer.succeed(People, {
    bio: (id: number) =>
      Effect.promise(() => {
        calls++
        return gate
      }).pipe(Effect.as(`Bio of person ${id}`))
  })
  return { layer, release: () => release(), calls: () => calls }
}

const sleep = (ms: number) => new Promise<"timeout">((r) => setTimeout(() => r("timeout"), ms))

const document = (page: HtmlServer.Rendered<unknown>) =>
  `<!doctype html><html ${page.htmlAttributes}><head>${page.head}<script type="module" src="/client.js"></script></head><body ${page.bodyAttributes}><div id="app">${page.html}</div><script type="application/json" id="state">${
    HtmlServer.serializeState(page.state)
  }</script></body></html>`

// ---------------------------------------------------------------------------
// Streaming prototype
// ---------------------------------------------------------------------------

const serverHtmlHost: Context.Service.Shape<typeof Html.Host> = {
  focus: () => {},
  blur: () => {},
  scrollIntoView: () => {},
  measure: () => ({ x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0 }),
  select: () => {},
  requestSubmit: () => false,
  showPicker: () => false
}

interface Range {
  readonly path: string
  readonly start: number
  readonly end: number
  readonly children: Array<Range>
}

/** The instance ranges in server HTML, outermost first. */
const rangesOf = (html: string): { readonly roots: Array<Range>; readonly byPath: Map<string, Range> } => {
  const roots: Array<Range> = []
  const byPath = new Map<string, Range>()
  const stack: Array<{ path: string; start: number; children: Array<Range> }> = []
  for (const match of html.matchAll(/<!--([\[\]][^>]*?)-->/g)) {
    const marker = markers.parse(match[1]!)!
    if (marker._tag === "Open") {
      stack.push({ path: marker.path, start: match.index! + match[0].length, children: [] })
    } else {
      const open = stack.pop()!
      const range = { path: open.path, start: open.start, end: match.index!, children: open.children }
      byPath.set(range.path, range)
      ;(stack.at(-1)?.children ?? roots).push(range)
    }
  }
  return { roots, byPath }
}

const own = (html: string, range: Range) => {
  let out = ""
  let at = range.start
  for (const child of range.children) {
    out += html.slice(at, child.start) + "\u0000"
    at = child.end
  }
  return out + html.slice(at, range.end)
}

/** The outermost ranges whose markup changed between the shell and the final render. */
export const changedRanges = (shell: string, final: string): Array<[string, string]> => {
  const before = rangesOf(shell).byPath
  const out: Array<[string, string]> = []
  const visit = (range: Range) => {
    const was = before.get(range.path)
    const content = final.slice(range.start, range.end)
    if (was !== undefined && shell.slice(was.start, was.end) === content) return
    if (
      was !== undefined && own(shell, was) === own(final, range) &&
      was.children.map((c) => c.path).join() === range.children.map((c) => c.path).join()
    ) return range.children.forEach(visit)
    out.push([range.path, content])
  }
  rangesOf(final).roots.forEach(visit)
  return out
}

/** The inline script the late chunk runs: moves each template's content into its range. */
const swap = (doc: globalThis.Document) => {
  for (const template of doc.querySelectorAll<HTMLTemplateElement>("template[data-eui]")) {
    const path = template.dataset.eui!
    const walker = doc.createTreeWalker(doc.body, 128)
    let open: Node | undefined
    let close: Node | undefined
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const data = (node as Comment).data
      if (open === undefined && data === "[" + path) open = node
      else if (open !== undefined && data === "]" + path) {
        close = node
        break
      }
    }
    if (open !== undefined && close !== undefined) {
      while (open.nextSibling !== close) open.nextSibling!.remove()
      ;(close as ChildNode).before(template.content)
    }
    template.remove()
  }
}
const swapSource = `(${swap.toString()})(document)`

const streamingPages = (
  people: Layer.Layer<People>,
  options: { readonly shell: number; readonly budget: number },
  log: Array<string>,
  shellStates: Array<unknown> = []
) =>
  HttpRouter.use(Effect.fnUntraced(function*(router) {
    yield* router.add("GET", "*", (request) =>
      Effect.gen(function*() {
        const resolved = AppRoute.resolve(request.url)
        const notFound = resolved._tag === "None" || resolved.value.notFound
        const chunks = yield* Queue.unbounded<string, import("effect/Cause").Done>()
        const first = yield* Deferred.make<number>()
        const shellWriter = server.makeWriter()
        const finalWriter = server.makeWriter()
        let shellHtml: string | undefined
        const tail = (state: unknown) =>
          `<script type="application/json" id="state">${HtmlServer.serializeState(state as any)}</script></body></html>`
        const head = (raw: unknown) => {
          const h = server.htmlHead(raw)
          return `<!doctype html><html ${server.attributes(server.htmlOwned(h))}><head>${server.headTags(h)}<script type="module" src="/client.js"></script></head><body ${
            server.attributes(server.bodyOwned(h))
          }><div id="app">`
        }
        const render = runtime.prerender(App as any, Router.props(AppRoute), {
          budget: options.budget,
          elements: [Html.name],
          sink: finalWriter,
          shell: {
            after: options.shell,
            sink: shellWriter,
            done: (rawHead, _model, state) =>
              Effect.suspend(() => {
                shellStates.push(state)
                shellHtml = shellWriter.html()
                log.push("shell")
                return Effect.andThen(
                  Queue.offer(chunks, head(rawHead) + shellHtml + "</div>"),
                  // The status is decided here, from what the shell knows.
                  Deferred.succeed(first, notFound ? 404 : 200)
                )
              })
          }
        }).pipe(
          Effect.provideService(Html.Host, serverHtmlHost),
          Effect.flatMap((rendered) =>
            Effect.suspend(() => {
              const final = finalWriter.html()
              log.push("final")
              if (shellHtml === undefined) {
                // Everything settled before the shell deadline: one chunk, as today.
                return Effect.andThen(
                  Queue.offer(chunks, head(rendered.head) + final + "</div>" + tail(rendered.state)),
                  Deferred.succeed(first, notFound ? 404 : 200)
                )
              }
              const late = changedRanges(shellHtml, final)
                .map(([path, html]) => `<template data-eui="${markers.open(path).slice(5, -3)}">${html}</template>`)
                .join("")
              return Queue.offer(chunks, late + `<script>${swapSource}</script>` + tail(rendered.state))
            })
          ),
          Effect.ensuring(Queue.end(chunks)),
          Effect.provide(Router.static({ routes: AppRoute, url: request.url })),
          Effect.provide(people)
        )
        yield* Effect.forkDetach(render)
        const status = yield* Deferred.await(first)
        return HttpServerResponse.stream(
          Stream.fromQueue(chunks).pipe(Stream.encodeText),
          { status, contentType: "text/html" }
        )
      })
    )
  }))

// ---------------------------------------------------------------------------

describe("EXPERIMENT: a page with a gated section", { concurrent: false }, () => {
  it("current SSR, budget 2 s: nothing reaches the client until the gate opens", async () => {
    const bio = gated()
    const { dispose, handler } = HttpRouter.toWebHandler(
      layerHttp(App, { routes: AppRoute, document, budget: "2 seconds" }).pipe(Layer.provide(bio.layer)),
      { disableLogger: true }
    )
    try {
      const t0 = performance.now()
      const pending = handler(new Request("http://localhost/people/1"))
      assert.strictEqual(await Promise.race([pending, sleep(300)]), "timeout")
      bio.release()
      const response = await pending
      const body = await response.text()
      console.log("current/2s: first byte after", Math.round(performance.now() - t0), "ms (gate opened at ~300)")
      assert.include(body, "<h1>Person 1</h1>")
      assert.include(body, "Bio of person 1")
      assert.include(body, "GetBio")
    } finally {
      await dispose()
    }
  })

  it("current SSR, budget 100 ms: the shell arrives at the budget, and the client fetches the section", async () => {
    const bio = gated()
    const { dispose, handler } = HttpRouter.toWebHandler(
      layerHttp(App, { routes: AppRoute, document, budget: "100 millis" }).pipe(Layer.provide(bio.layer)),
      { disableLogger: true }
    )
    try {
      const t0 = performance.now()
      const response = await handler(new Request("http://localhost/people/1"))
      const body = await response.text()
      console.log("current/100ms: whole document after", Math.round(performance.now() - t0), "ms, gate still closed")
      assert.include(body, "<p id=\"bio\">Loading</p>")
      assert.notInclude(body, "Bio of person 1")
      const state = JSON.parse(body.match(/id="state">(.*?)<\/script>/)![1]!)
      assert.deepStrictEqual(state["~query"], {})
      bio.release()
    } finally {
      await dispose()
    }
  })

  it("streaming prototype: the shell arrives at once, the section on the same response", async () => {
    const bio = gated()
    const log: Array<string> = []
    const { dispose, handler } = HttpRouter.toWebHandler(
      streamingPages(bio.layer, { shell: 20, budget: 2000 }, log),
      { disableLogger: true }
    )
    try {
      const t0 = performance.now()
      const response = await handler(new Request("http://localhost/people/1"))
      assert.strictEqual(response.status, 200)
      const reader = response.body!.getReader()
      const decoder = new TextDecoder()
      const first = decoder.decode((await reader.read()).value)
      console.log("stream: first chunk after", Math.round(performance.now() - t0), "ms,", first.length, "bytes")
      console.log("stream: first chunk =", first)
      assert.include(first, "<title data-eui>Person 1 · App</title>")
      assert.include(first, "<script type=\"module\" src=\"/client.js\">")
      assert.include(first, "<h1>Person 1</h1>")
      assert.include(first, "<p id=\"bio\">Loading</p>")
      assert.notInclude(first, "id=\"state\"")
      assert.deepStrictEqual(log, ["shell"])
      await sleep(200)
      bio.release()
      let rest = ""
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        rest += decoder.decode(chunk.value)
      }
      console.log("stream: late chunk =", rest.replace(/<script>.*?<\/script>/, "<script>swap</script>"))
      assert.include(rest, "Bio of person 1")
      assert.include(rest, "GetBio")

      // The client: the parser has the shell, then the late chunk runs its swap, then the module script hydrates.
      const app = globalThis.document.body.appendChild(globalThis.document.createElement("div"))
      app.innerHTML = first.slice(first.indexOf("<div id=\"app\">") + 14, -6)
      const nav = app.querySelector("nav")!
      const h1 = app.querySelector("h1")!
      const lateHtml = rest.slice(0, rest.indexOf("<script>"))
      globalThis.document.body.insertAdjacentHTML("beforeend", lateHtml)
      swap(globalThis.document)
      assert.strictEqual(app.querySelector("#bio")!.textContent, "Bio of person 1")
      assert.strictEqual(app.querySelector("nav"), nav, "the shell's nodes outside the late range are kept")
      console.log("stream: h1 kept by the swap:", app.querySelector("h1") === h1)
      const state = JSON.parse(rest.match(/id="state">(.*?)<\/script>/)![1]!)
      const callsBefore = bio.calls()
      await Effect.runPromise(Effect.scoped(Effect.gen(function*() {
        const root = yield* HtmlHydrate.hydrateEffect(App, Router.props(AppRoute), app, state).pipe(
          Effect.provide([Router.memory({ routes: AppRoute, url: "/people/1" }), bio.layer])
        )
        yield* root.adopted
        assert.strictEqual(app.querySelector("nav"), nav, "hydration adopts the streamed nodes")
        assert.strictEqual(app.querySelector("#bio")!.textContent, "Bio of person 1")
      })))
      assert.strictEqual(bio.calls(), callsBefore, "the client fetches nothing")
      app.remove()
    } finally {
      await dispose()
    }
  })

  it("hydrating before the section arrives: the shell's DOM with the final state", async () => {
    const bio = gated()
    const log: Array<string> = []
    let shellState: unknown
    const { dispose, handler } = HttpRouter.toWebHandler(
      streamingPages(bio.layer, { shell: 20, budget: 2000 }, log),
      { disableLogger: true }
    )
    try {
      const response = await handler(new Request("http://localhost/people/1"))
      const reader = response.body!.getReader()
      const decoder = new TextDecoder()
      const first = decoder.decode((await reader.read()).value)
      bio.release()
      let rest = ""
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        rest += decoder.decode(chunk.value)
      }
      const state = JSON.parse(rest.match(/id="state">(.*?)<\/script>/)![1]!)
      const app = globalThis.document.body.appendChild(globalThis.document.createElement("div"))
      app.innerHTML = first.slice(first.indexOf("<div id=\"app\">") + 14, -6)
      const bioNode = app.querySelector("#bio")!
      const warnings: Array<unknown> = []
      const warn = console.warn
      console.warn = (...args) => warnings.push(args)
      try {
        await Effect.runPromise(Effect.scoped(Effect.gen(function*() {
          const root = yield* HtmlHydrate.hydrateEffect(App, Router.props(AppRoute), app, state).pipe(
            Effect.provide([Router.memory({ routes: AppRoute, url: "/people/1" }), bio.layer])
          )
          yield* root.adopted
          yield* Effect.sleep(30)
          console.log("early hydration: #bio text =", JSON.stringify(app.querySelector("#bio")?.textContent), "same node:", app.querySelector("#bio") === bioNode)
        })))
      } finally {
        console.warn = warn
      }
      console.log("early hydration: warnings =", JSON.stringify(warnings).slice(0, 600))
      void shellState
      app.remove()
    } finally {
      await dispose()
    }
  })
  it("hydrating with the shell's state before the late chunk: the client fetches again, and the swap detaches its nodes", async () => {
    const bio = gated()
    const shellStates: Array<any> = []
    const { dispose, handler } = HttpRouter.toWebHandler(
      streamingPages(bio.layer, { shell: 20, budget: 2000 }, [], shellStates),
      { disableLogger: true }
    )
    try {
      const response = await handler(new Request("http://localhost/people/1"))
      const reader = response.body!.getReader()
      const decoder = new TextDecoder()
      const first = decoder.decode((await reader.read()).value)
      const app = globalThis.document.body.appendChild(globalThis.document.createElement("div"))
      app.innerHTML = first.slice(first.indexOf("<div id=\"app\">") + 14, -6)
      console.log("shell state =", JSON.stringify(shellStates[0]))
      const serverCalls = bio.calls()
      await Effect.runPromise(Effect.scoped(Effect.gen(function*() {
        const root = yield* HtmlHydrate.hydrateEffect(App, Router.props(AppRoute), app, shellStates[0]).pipe(
          Effect.provide([Router.memory({ routes: AppRoute, url: "/people/1" }), bio.layer])
        )
        yield* root.adopted
        const hydratedBio = app.querySelector("#bio")!
        bio.release()
        let rest = ""
        for (let chunk = yield* Effect.promise(() => reader.read()); !chunk.done; chunk = yield* Effect.promise(() => reader.read())) {
          rest += decoder.decode(chunk.value)
        }
        const comments: Array<string> = []
        const walker = globalThis.document.createTreeWalker(app, 128)
        for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) comments.push((n as Comment).data)
        console.log("markers left after hydration:", JSON.stringify(comments), "| late chunk:", rest.slice(0, rest.indexOf("<script>")))
        globalThis.document.body.insertAdjacentHTML("beforeend", rest.slice(0, rest.indexOf("<script>")))
        swap(globalThis.document)
        yield* Effect.sleep(50)
        console.log("early/shell state: client bio calls =", bio.calls() - serverCalls,
          "| hydrated #bio still in document:", hydratedBio.isConnected,
          "| visible #bio =", JSON.stringify(app.querySelector("#bio")!.textContent),
          "| detached #bio =", JSON.stringify(hydratedBio.textContent))
      })))
      app.remove()
    } finally {
      await dispose()
    }
  })

  it("a late failure can't change the status: the shell already sent 200", async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const people = Layer.succeed(People, {
      bio: () => Effect.promise(() => gate).pipe(Effect.andThen(Effect.die("record gone")))
    })
    const { dispose, handler } = HttpRouter.toWebHandler(
      streamingPages(people, { shell: 20, budget: 2000 }, []),
      { disableLogger: true }
    )
    const current = HttpRouter.toWebHandler(
      layerHttp(App, {
        routes: AppRoute,
        document,
        budget: "2 seconds",
        status: (_route, model) => model === undefined ? 500 : 200
      }).pipe(Layer.provide(people)),
      { disableLogger: true }
    )
    try {
      const response = await handler(new Request("http://localhost/people/1"))
      const pendingCurrent = current.handler(new Request("http://localhost/people/1"))
      release()
      const body = await response.text()
      console.log("late defect, late chunk:", body.slice(body.indexOf("</div>", body.indexOf("<!--]/App-->")) + 6, body.indexOf("<script>")))
      const currentResponse = await pendingCurrent
      const currentBody = await currentResponse.text()
      console.log("late defect: streamed status", response.status, "| bio:", body.match(/<p id="bio">(.*?)<\/p>/g),
        "| current status", currentResponse.status, "| bio:", currentBody.match(/<p id="bio">(.*?)<\/p>/g))
    } finally {
      await dispose()
      await current.dispose()
    }
  })
})
