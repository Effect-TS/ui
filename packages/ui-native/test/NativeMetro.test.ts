import { NativeMetro } from "@effect/ui-native/node"
import * as Fs from "node:fs"
import * as Os from "node:os"
import * as Path from "node:path"
import { afterAll, assert, beforeAll, describe, it, vi } from "vitest"

// Both cases build into one fixture as a release, so they run in turn.
describe("NativeMetro.withEffectUi", { concurrent: false }, () => {
  // Vite reports real paths, as Metro does.
  const root = Fs.realpathSync(
    Fs.mkdtempSync(Path.join(Os.tmpdir(), "ui-native-prebundle-"))
  )
  beforeAll(() => {
    vi.stubEnv("NODE_ENV", "production")
  })
  afterAll(() => {
    vi.unstubAllEnvs()
    Fs.rmSync(root, { recursive: true, force: true })
  })
  const write = (file: string, content: string) => {
    Fs.mkdirSync(Path.dirname(Path.join(root, file)), { recursive: true })
    Fs.writeFileSync(Path.join(root, file), content)
  }
  write("package.json", JSON.stringify({ main: "src/main" }))
  write(
    "src/main.ts",
    `import { Platform } from "react-native"
import { title } from "./title"
import { flavor } from "./flavor"
import { topping } from "./topping"
export default [Platform, title, flavor, topping]
`
  )
  write("src/title.ts", `export const title = "plain title"\n`)
  write("src/title.native.ts", `export const title = "native title"\n`)
  write("src/title.android.ts", `export const title = "android title"\n`)
  write("src/flavor.ts", `export const flavor = "plain flavor"\n`)
  write("src/custom.ts", `export const flavor = "custom flavor"\n`)
  write("src/topping.ts", `export const topping = "plain topping"\n`)
  write("src/sauce.ts", `export const topping = "sauce topping"\n`)

  const readBundle = (
    config: NativeMetro.MetroConfig,
    entry: string,
    platform: string
  ) => {
    const found = config.resolver!.resolveRequest!(
      {
        dev: false,
        resolveRequest: () => ({
          type: "sourceFile",
          filePath: Path.join(root, entry)
        })
      },
      "./" + entry,
      platform
    )
    return Fs.readFileSync(found.filePath!, "utf8")
  }

  it(
    "swaps the resolved entry for a pre-bundle that resolves as Metro does",
    async () => {
      const config = await NativeMetro.withEffectUi({
        projectRoot: root,
        resolver: {
          sourceExts: ["ts", "js"],
          // One alias returns a file, the other renames the import.
          resolveRequest: (context, moduleName, platform) =>
            moduleName === "./flavor"
              ? {
                type: "sourceFile",
                filePath: Path.join(root, "src/custom.ts")
              }
              : context.resolveRequest(
                context,
                moduleName === "./topping" ? "./sauce" : moduleName,
                platform
              )
        }
      })
      const android = readBundle(config, "src/main.ts", "android")
      const ios = readBundle(config, "src/main.ts", "ios")
      assert.include(android, "android title")
      assert.include(ios, "native title")
      assert.notInclude(ios, "plain title")
      assert.include(android, "custom flavor")
      assert.notInclude(android, "plain flavor")
      assert.include(android, "sauce topping")
      assert.notInclude(android, "plain topping")
      assert.match(android, /from "react-native"/)
    },
    30_000
  )

  it(
    "drops unused definitions, kit modules and Css helpers, and keeps opt-in networking",
    async () => {
      const link = (name: string, target: string) => {
        Fs.mkdirSync(Path.join(root, "node_modules", Path.dirname(name)), {
          recursive: true
        })
        Fs.symlinkSync(target, Path.join(root, "node_modules", name))
      }
      const pkg = Path.resolve(import.meta.dirname, "..")
      link("@effect/ui-native", pkg)
      link("effect", Path.join(pkg, "node_modules/effect"))
      // Outside the package, whose `sideEffects` would drop the whole module.
      write(
        "src/toggle.ts",
        `import * as Native from "@effect/ui-native/Native"
export const toggle = Native.defineView(() => new Native.Element("toggle"), {
  viewName: "FixtureToggleView"
})
`
      )
      const app = (imports: string, child: string) =>
        `import * as Native from "@effect/ui-native/Native"
import * as NativeApp from "@effect/ui-native/NativeApp"
import * as Schema from "effect/Schema"
${imports}
const App = Native.component({ name: "App", model: Schema.Number }).make({
  init: () => 0,
  view: (h) => h.view.style({ flex: 1 }).children(${child})
})
NativeApp.register(NativeApp.mount(App, {}))
`
      write("src/plain.ts", app("", ""))
      write(
        "src/unused.ts",
        app(
          [
            `import { clear, setSelection } from "@effect/ui-native/Native"`,
            `import "@effect/ui-native"`,
            `import { Pan, Pressable } from "@effect/ui-native/kit"`,
            `import "./toggle"`
          ].join("\n"),
          ""
        )
      )
      write("src/used.ts", app(`import { toggle } from "./toggle"`, "toggle"))
      write(
        "src/css.ts",
        app(
          `import { Css } from "@effect/ui-native/kit"`,
          `h.view.style({ transform: Css.transform("scale(2)") })`
        )
      )
      write(
        "src/networking.ts",
        app(`import "@effect/ui-native/networking"`, "")
      )
      const list = (pin: string) =>
        app(
          `import { Animation, VirtualList } from "@effect/ui-native/kit"`,
          `VirtualList(h, {
  props: { count: 100, itemSize: 48, sticky: [0] },
  view: (list) =>
    list.list(h.scroll).children(
      list.items.map((index) => list.item({ element: h.view${pin}, index }))
    )
})`
        )
      write("src/list.ts", list(""))
      write("src/pinned.ts", list(".pipe(Animation.stickyHeader())"))
      const bundle = async (entry: string) => {
        const config = await NativeMetro.withEffectUi<NativeMetro.MetroConfig>(
          { projectRoot: root, resolver: { sourceExts: ["ts", "js"] } },
          { entry, platforms: ["android"] }
        )
        return readBundle(config, entry, "android")
      }
      const plain = await bundle("src/plain.ts")
      assert.strictEqual(await bundle("src/unused.ts"), plain)
      assert.notInclude(plain, "setSelection")
      assert.notInclude(plain, "react-native/Libraries/Core/setUpXHR")
      assert.include(await bundle("src/used.ts"), "FixtureToggleView")
      // Each Css helper brings only its parser and drops unused kit controls.
      const css = await bundle("src/css.ts")
      assert.include(css, "processTransform")
      assert.notInclude(css, "processBoxShadow")
      assert.notInclude(css, "AndroidSwitch")
      assert.notInclude(css, "activityIndicator")
      // A list that doesn't dock its headers keeps none of the hold.
      assert.notInclude(await bundle("src/list.ts"), "installHold")
      assert.include(await bundle("src/pinned.ts"), "installHold")
      const networking = await bundle("src/networking.ts")
      assert.include(networking, "react-native/Libraries/Core/setUpXHR")
    },
    30_000
  )

  it("fails rather than resolve an import for another platform", async () => {
    const error = await NativeMetro.withEffectUi({
      projectRoot: root,
      resolver: {
        sourceExts: ["ts", "js"],
        resolveRequest: (context, moduleName, platform) =>
          context.resolveRequest(
            context,
            moduleName,
            moduleName === "./title" ? null : platform
          )
      }
    }, { platforms: ["android"] }).then(
      () => undefined,
      (error: Error) => error
    )
    assert.include(error?.message, "./title on platform null")
  }, 30_000)

  it(
    "leaves asset imports external, preserves package asset importers, and rejects require of assets",
    async () => {
      // Scale-only relative asset, nested scale-only package assets (via export
      // map and via external), and a resolveRequest assetFiles alias.
      write("src/mark@2x.png", "png-2x")
      write("src/badge@2x.png", "png-badge")
      write(
        "node_modules/nested-consumer/package.json",
        JSON.stringify({ name: "nested-consumer", main: "index.js" })
      )
      write(
        "node_modules/nested-consumer/index.js",
        `import exportedIcon from "exported-images/icon.png"
import externalIcon from "private-images/icon.png"
export default [exportedIcon, externalIcon]
`
      )
      write(
        "node_modules/nested-consumer/node_modules/exported-images/package.json",
        JSON.stringify({
          name: "exported-images",
          exports: { "./icon.png": "./art/logo.png" }
        })
      )
      write(
        "node_modules/nested-consumer/node_modules/exported-images/art/logo@2x.png",
        "png-exported-2x"
      )
      write(
        "node_modules/nested-consumer/node_modules/private-images/icon@2x.png",
        "png-external-2x"
      )
      write(
        "src/assets-entry.ts",
        `import mark from "./mark.png"
import badge from "./badge"
import nestedIcons from "nested-consumer"
export default [mark, badge, nestedIcons]
`
      )
      const config = await NativeMetro.withEffectUi(
        {
          projectRoot: root,
          resolver: {
            sourceExts: ["ts", "js"],
            assetExts: ["png"],
            resolveRequest: (context, moduleName, platform) =>
              moduleName === "./badge"
                ? {
                  type: "assetFiles",
                  filePaths: [Path.join(root, "src/badge@2x.png")]
                }
                : context.resolveRequest(context, moduleName, platform)
          }
        },
        {
          entry: "src/assets-entry.ts",
          platforms: ["android"],
          external: ["private-images"]
        }
      )
      const bundle = readBundle(config, "src/assets-entry.ts", "android")
      assert.notInclude(bundle, "data:image")
      const imports = [...bundle.matchAll(/from "([^"]+)"/g)].map((m) => m[1]!)
      assert.include(imports, Path.join(root, "src/mark.png"))
      assert.include(imports, Path.join(root, "src/badge.png"))

      // Non-path asset imports resolve through Metro with their original importer.
      const seen: Array<readonly [string, string]> = []
      for (const specifier of imports) {
        if (Path.isAbsolute(specifier)) continue
        config.resolver!.resolveRequest!(
          {
            dev: false,
            originModulePath: Path.join(
              root,
              "node_modules/.cache/@effect/ui-native/main.android.js"
            ),
            resolveRequest: (
              ctx: { readonly originModulePath: string },
              name: string
            ) => {
              seen.push([ctx.originModulePath, name])
              return { type: "assetFiles", filePaths: [] }
            }
          },
          specifier,
          "android"
        )
      }
      const consumerPath = Path.join(
        root,
        "node_modules/nested-consumer/index.js"
      )
      assert.deepStrictEqual(seen, [
        [consumerPath, "exported-images/icon.png"],
        [consumerPath, "private-images/icon.png"]
      ])

      for (const target of ["./mark.png", "expo-icons/mark.png"]) {
        write(
          "src/require-asset.ts",
          `declare const require: (id: string) => number
export default require("${target}")
`
        )
        const error = await NativeMetro.withEffectUi({
          projectRoot: root,
          resolver: { sourceExts: ["ts", "js"], assetExts: ["png"] }
        }, { entry: "src/require-asset.ts", platforms: ["android"] }).then(
          () => undefined,
          (err: Error) => err
        )
        assert.include(error?.message, "static `import`")
      }
    },
    30_000
  )
})
