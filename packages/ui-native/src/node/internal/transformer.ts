/**
 * The Babel transformer `withEffectUi` gives Metro for a pre-bundled
 * release. It turns the entry into a module that requires the entry's
 * pre-bundle, and hands every file to the app's own transformer. Metro
 * hands the community CLI's entry over as given, without resolving it, so
 * this is the one place the entry can be swapped for every CLI.
 *
 * Metro loads it in its workers, which get its settings from the
 * environment `withEffectUi` sets.
 *
 * @internal
 */
import * as Crypto from "node:crypto"
import * as Fs from "node:fs"
import * as Module from "node:module"
import * as Path from "node:path"

/** @internal */
export interface Settings {
  /** The app's own Babel transformer. */
  readonly upstream: string
  /** Each platform's entry, and the pre-bundle that replaces it. */
  readonly bundles: Readonly<
    Record<string, { readonly entry: string; readonly file: string }>
  >
}

/** @internal */
export const variable = "EFFECT_UI_NATIVE_PREBUNDLE"

interface Args {
  readonly filename: string
  readonly src: string
  readonly options: {
    readonly dev: boolean
    readonly platform: string | null
    readonly projectRoot: string
  }
}

let raw: string | undefined
let settings: Settings
let upstream: {
  transform: (args: Args) => unknown
  getCacheKey?: (...args: ReadonlyArray<unknown>) => string
}

const load = () => {
  const current = process.env[variable]!
  if (current !== raw) {
    raw = current
    settings = JSON.parse(current)
    upstream = Module.createRequire(import.meta.url)(settings.upstream)
  }
}

const isFile = (path: string, file: string) => {
  try {
    return path === file || Fs.realpathSync(path) === file
  } catch {
    return false
  }
}

/** @internal */
// oxlint-disable-next-line effect/no-unused-internal -- Metro calls it.
export const transform = (args: Args): unknown => {
  load()
  const { dev, platform, projectRoot } = args.options
  const bundle = platform === null ? undefined : settings.bundles[platform]
  return upstream.transform(
    !dev && bundle !== undefined &&
      isFile(Path.resolve(projectRoot, args.filename), bundle.entry)
      ? {
        ...args,
        src: `module.exports = require(${JSON.stringify(bundle.file)})\n`
      }
      : args
  )
}

/** @internal */
// oxlint-disable-next-line effect/no-unused-internal -- Metro calls it.
export const getCacheKey = (...args: ReadonlyArray<unknown>): string => {
  load()
  // Metro would otherwise key its cache on the upstream file itself.
  const hash = Crypto.createHash("sha1")
    .update(Fs.readFileSync(settings.upstream))
    .digest("hex")
  return `${upstream.getCacheKey?.(...args) ?? ""}$${hash}$${raw}`
}
