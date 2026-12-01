import { plugin as registerBunPlugin, type BunPlugin } from "bun"
import { readFile } from "node:fs/promises"
import {
  isEmberVirtualImport,
  resolveEmberVirtualImport,
  stripQueryAndHash,
  transformEmberSource,
  type ResolveImportPath,
} from "./ember-transform.js"

const emberTransformStateKey = Symbol.for("opentui.ember.transform")

type EmberTransformRuntime = {
  resolvePath?: ResolveImportPath
}

type EmberTransformState = {
  installed: boolean
  runtime?: EmberTransformRuntime
}

type GlobalEmberTransformState = typeof globalThis & {
  [emberTransformStateKey]?: EmberTransformState
}

export interface CreateEmberTransformPluginOptions {
  resolvePath?: ResolveImportPath
}

const getEmberTransformState = (): EmberTransformState => {
  const state = globalThis as GlobalEmberTransformState
  state[emberTransformStateKey] ??= { installed: false }
  return state[emberTransformStateKey]
}

const getEmberTransformRuntime = (): EmberTransformRuntime => {
  return getEmberTransformState().runtime ?? {}
}

const hasEmberTransformRuntime = (input: CreateEmberTransformPluginOptions): boolean => {
  return input.resolvePath !== undefined
}

export function ensureEmberTransformPlugin(input: CreateEmberTransformPluginOptions = {}): boolean {
  const state = getEmberTransformState()

  if (hasEmberTransformRuntime(input)) {
    state.runtime = {
      resolvePath: input.resolvePath,
    }
  }

  if (state.installed) {
    return false
  }

  registerBunPlugin(createEmberTransformPlugin())
  state.installed = true
  return true
}

export function resetEmberTransformPluginState(): void {
  const state = getEmberTransformState()
  state.installed = false
  delete state.runtime
}

const glimmerComponentFilter = /[/\\]node_modules[/\\]@glimmer[/\\]component[/\\]dist[/\\].*\.js(?:[?#].*)?$/
const emberScriptFilter = /\.g[jt]s(?:[?#].*)?$/
const workspaceSourceFilter = /^(?!.*[/\\]node_modules[/\\]).*\.[cm]?[jt]s(?:[?#].*)?$/

function shouldTransformWorkspaceModule(code: string, resolvePath?: ResolveImportPath): boolean {
  if (resolvePath !== undefined) {
    return true
  }

  // Transform plain .ts/.js workspace modules only when they use Ember virtual imports,
  // legacy decorators (@tracked / @cached / @service), or template compilation helpers.
  return (
    /@(?:ember|glimmer)\//.test(code) ||
    /(?:^|[\s;{])@(?:tracked|cached|service|action)\b/m.test(code) ||
    code.includes("@ember/template-compil")
  )
}

function inferBunLoader(path: string): "js" | "ts" {
  return /\.[cm]?ts$/.test(path) ? "ts" : "js"
}

export function createEmberTransformPlugin(input: CreateEmberTransformPluginOptions = {}): BunPlugin {
  return {
    name: "bun-plugin-ember",
    setup: (build) => {
      // Rewrite Ember virtual specifiers inside @glimmer/component's distributed JS
      // without transforming unrelated node_modules CJS/ESM files.
      build.onLoad({ filter: glimmerComponentFilter }, async (args) => {
        const path = stripQueryAndHash(args.path)
        const code = await readFile(path, "utf8")
        const runtime = getEmberTransformRuntime()
        const resolvePath = input.resolvePath ?? runtime.resolvePath
        const contents = await transformEmberSource(code, {
          filename: path,
          resolvePath,
        })

        return {
          contents,
          loader: "js",
        }
      })

      // Always transform .gjs and .gts modules (including inside node_modules if an addon ships them).
      build.onLoad({ filter: emberScriptFilter }, async (args) => {
        const path = stripQueryAndHash(args.path)
        const code = await readFile(path, "utf8")
        const runtime = getEmberTransformRuntime()
        const resolvePath = input.resolvePath ?? runtime.resolvePath
        const contents = await transformEmberSource(code, {
          filename: path,
          resolvePath,
        })

        return {
          contents,
          loader: "js",
        }
      })

      // Transform workspace .ts/.js modules when they use Ember virtual imports, decorators,
      // or when a custom runtime resolvePath is active.
      build.onLoad({ filter: workspaceSourceFilter }, async (args) => {
        const path = stripQueryAndHash(args.path)
        const code = await readFile(path, "utf8")
        const runtime = getEmberTransformRuntime()
        const resolvePath = input.resolvePath ?? runtime.resolvePath

        if (!shouldTransformWorkspaceModule(code, resolvePath)) {
          return {
            contents: code,
            loader: inferBunLoader(path),
          }
        }

        const contents = await transformEmberSource(code, {
          filename: path,
          resolvePath,
        })

        return {
          contents,
          loader: "js",
        }
      })
    },
  }
}

export { isEmberVirtualImport, resolveEmberVirtualImport }

const emberTransformPlugin = createEmberTransformPlugin()

export default emberTransformPlugin
