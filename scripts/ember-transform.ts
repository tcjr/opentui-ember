import * as babel from "@babel/core"
import {
  transformAsync,
  transformSync,
  types,
  type InputOptions,
  type NodePath,
  type PluginItem,
  type PluginObject,
  type PresetItem,
} from "@babel/core"
import decoratorsPlugin from "@babel/plugin-proposal-decorators"
import classPropertiesPlugin from "@babel/plugin-transform-class-properties"
import classStaticBlockPlugin from "@babel/plugin-transform-class-static-block"
import tsPreset from "@babel/preset-typescript"
import emberTemplateCompilation from "babel-plugin-ember-template-compilation/browser"
import { Preprocessor } from "content-tag"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"

export type ResolveImportPath = (specifier: string) => string | null

export interface TransformEmberSourceOptions {
  filename: string
  resolvePath?: ResolveImportPath
  resolveEmberImports?: boolean
}

const require = createRequire(import.meta.url)

const nodeModulesPattern = /[/\\]node_modules[/\\]/
const gjsGtsPattern = /\.g[jt]s$/
const tsPattern = /\.(?:[cm]?tsx?|gts)$/

export function stripQueryAndHash(path: string): string {
  const searchIndex = path.indexOf("?")
  const hashIndex = path.indexOf("#")
  const end = [searchIndex, hashIndex].filter((index) => index >= 0).sort((a, b) => a - b)[0]
  return end === undefined ? path : path.slice(0, end)
}

export function isNodeModulesPath(path: string): boolean {
  return nodeModulesPattern.test(path)
}

let cachedVirtualMap: Map<string, string> | null = null

function getEmberVirtualImportMap(): Map<string, string> {
  if (cachedVirtualMap) {
    return cachedVirtualMap
  }

  const map = new Map<string, string>()
  try {
    const pkg = require("ember-source/package.json") as {
      "ember-addon"?: { "renamed-modules"?: Record<string, string> }
    }
    const renamed = pkg["ember-addon"]?.["renamed-modules"] ?? {}
    for (const [virtualPath, targetPath] of Object.entries(renamed)) {
      map.set(virtualPath, targetPath)
      if (virtualPath.endsWith("/index.js")) {
        map.set(virtualPath.slice(0, -"/index.js".length), targetPath)
      } else if (virtualPath.endsWith(".js")) {
        map.set(virtualPath.slice(0, -".js".length), targetPath)
      }
    }
    if (!map.has("backburner.js") && map.has("backburner")) {
      map.set("backburner.js", map.get("backburner")!)
    }
  } catch {
    const fallback: Record<string, string> = {
      "@ember/application": "ember-source/@ember/application/index.js",
      "@ember/component": "ember-source/@ember/component/index.js",
      "@ember/component/helper": "ember-source/@ember/component/helper.js",
      "@ember/component/template-only": "ember-source/@ember/component/template-only.js",
      "@ember/debug": "ember-source/@ember/debug/index.js",
      "@ember/destroyable": "ember-source/@ember/destroyable/index.js",
      "@ember/helper": "ember-source/@ember/helper/index.js",
      "@ember/modifier": "ember-source/@ember/modifier/index.js",
      "@ember/modifier/on": "ember-source/@ember/modifier/on.js",
      "@ember/object": "ember-source/@ember/object/index.js",
      "@ember/owner": "ember-source/@ember/owner/index.js",
      "@ember/renderer": "ember-source/@ember/renderer/index.js",
      "@ember/runloop": "ember-source/@ember/runloop/index.js",
      "@ember/service": "ember-source/@ember/service/index.js",
      "@ember/template-compilation": "ember-source/@ember/template-compilation/index.js",
      "@ember/template-compiler": "ember-source/@ember/template-compiler/index.js",
      "@ember/template-factory": "ember-source/@ember/template-factory/index.js",
      "@glimmer/destroyable": "ember-source/@glimmer/destroyable/index.js",
      "@glimmer/tracking": "ember-source/@glimmer/tracking/index.js",
      "@glimmer/tracking/primitives/cache": "ember-source/@glimmer/tracking/primitives/cache/index.js",
      "@glimmer/validator": "ember-source/@glimmer/validator/index.js",
    }
    for (const [k, v] of Object.entries(fallback)) {
      map.set(k, v)
    }
  }

  cachedVirtualMap = map
  return map
}

export function resolveEmberVirtualImport(specifier: string): string | null {
  return getEmberVirtualImportMap().get(specifier) ?? null
}

export function isEmberVirtualImport(specifier: string): boolean {
  return getEmberVirtualImportMap().has(specifier)
}

export function getEmberTemplateCompilerPath(): string {
  try {
    return require.resolve("ember-source/ember-template-compiler/index.js")
  } catch {
    const emberPkgPath = require.resolve("ember-source/package.json")
    return join(dirname(emberPkgPath), "dist", "ember-template-compiler.js")
  }
}

let cachedTemplatePlugin: unknown | null = null
let cachedTemplatePluginPromise: Promise<unknown> | null = null

async function ensureTemplatePlugin(): Promise<unknown> {
  if (cachedTemplatePlugin) {
    return cachedTemplatePlugin
  }
  if (!cachedTemplatePluginPromise) {
    cachedTemplatePluginPromise = (async () => {
      const compilerPath = getEmberTemplateCompilerPath()
      const mod = await import(pathToFileURL(compilerPath).href)
      const compiler = mod?.default?.__esModule ? mod.default : mod
      const pluginInstance = await (
        emberTemplateCompilation as (babelApi: typeof babel, opts: { compiler: unknown }) => Promise<unknown>
      )(babel, { compiler })
      cachedTemplatePlugin = pluginInstance
      return pluginInstance
    })().catch((err) => {
      cachedTemplatePluginPromise = null
      throw err
    })
  }
  return cachedTemplatePluginPromise
}

export async function prepareEmberTransform(): Promise<void> {
  await ensureTemplatePlugin()
}

// The call forms babel-plugin-module-resolver rewrote, besides require() and import().
const moduleCalls = ["require.resolve", "System.import", "require.requireActual", "require.requireMock"].concat(
  ["genMockFromModule", "mock", "unmock", "doMock", "dontMock", "setMock", "requireActual", "requireMock"].map(
    (name) => "jest." + name,
  ),
)

function isModuleCall(path: NodePath<types.CallExpression>): boolean {
  const callee = path.get("callee")
  return (
    callee.isImport() || callee.isIdentifier({ name: "require" }) || moduleCalls.some((p) => callee.matchesPattern(p))
  )
}

function recordCastCalls(castCalls: WeakSet<types.Node>): PluginObject {
  // Leave a call alone whose argument was not a plain string before TypeScript erased its cast.
  return {
    visitor: {
      CallExpression(path: NodePath<types.CallExpression>) {
        if (isModuleCall(path) && !path.get("arguments")[0]?.isStringLiteral()) {
          castCalls.add(path.node)
        }
      },
      ImportExpression(path: NodePath<types.ImportExpression>) {
        if (!path.get("source").isStringLiteral()) {
          castCalls.add(path.node)
        }
      },
    },
  }
}

function emberImportResolver(options: TransformEmberSourceOptions, castCalls?: WeakSet<types.Node>): PluginObject {
  const rewrite = (source: NodePath<any> | NodePath<any>[] | undefined) => {
    if (Array.isArray(source) || !source?.isStringLiteral()) return
    const raw = source.node.value
    const resolved =
      options.resolvePath?.(raw) ?? (options.resolveEmberImports !== false ? resolveEmberVirtualImport(raw) : null)
    if (resolved && resolved !== raw) {
      source.replaceWith(types.stringLiteral(resolved))
    }
  }
  const visitor = {
    "ImportDeclaration|ExportNamedDeclaration|ExportAllDeclaration"(path: NodePath<any>) {
      rewrite(path.get("source"))
    },
    CallExpression(path: NodePath<types.CallExpression>) {
      if (!castCalls?.has(path.node) && isModuleCall(path)) rewrite(path.get("arguments")[0])
    },
    ImportExpression(path: NodePath<types.ImportExpression>) {
      if (!castCalls?.has(path.node)) rewrite(path.get("source"))
    },
  }
  return {
    visitor: {
      Program: { exit: (program: NodePath<types.Program>) => program.traverse(visitor) },
    },
  }
}

function prepareSourceAndBabelOptions(
  code: string,
  options: TransformEmberSourceOptions,
  templatePlugin: unknown,
): { source: string; babelOptions: InputOptions } {
  const filename = stripQueryAndHash(options.filename)
  const isGlimmerScript = gjsGtsPattern.test(filename)

  let source = code
  if (isGlimmerScript) {
    const preprocessor = new Preprocessor()
    source = preprocessor.process(code, { filename }).code
  }

  const inNodeModules = isNodeModulesPath(filename)
  const isTypeScript = !inNodeModules && tsPattern.test(filename)
  const shouldResolveImports = Boolean(options.resolvePath || options.resolveEmberImports !== false)

  const plugins: PluginItem[] = []
  const presets: PresetItem[] = []

  if (isTypeScript) {
    const castCalls = shouldResolveImports ? new WeakSet<types.Node>() : undefined
    if (isGlimmerScript || /@ember\/template-compil/.test(source)) {
      plugins.push(() => templatePlugin as PluginObject)
    }
    if (castCalls) {
      plugins.push(() => recordCastCalls(castCalls))
    }

    const pass2Plugins: PluginItem[] = [
      [decoratorsPlugin, { version: "legacy" }],
      classStaticBlockPlugin,
      classPropertiesPlugin,
    ]
    if (shouldResolveImports) {
      pass2Plugins.push(() => emberImportResolver(options, castCalls))
    }

    presets.push([tsPreset, { ignoreExtensions: true }], () => ({ plugins: pass2Plugins }))
  } else {
    if (!inNodeModules) {
      if (isGlimmerScript || /@ember\/template-compil/.test(source)) {
        plugins.push(() => templatePlugin as PluginObject)
      }
      plugins.push([decoratorsPlugin, { version: "legacy" }], classStaticBlockPlugin, classPropertiesPlugin)
    }

    if (shouldResolveImports) {
      plugins.push(() => emberImportResolver(options))
    }
  }

  return {
    source,
    babelOptions: {
      filename,
      configFile: false,
      babelrc: false,
      browserslistConfigFile: false,
      targets: { node: "26" },
      ...(isTypeScript ? { passPerPreset: true } : {}),
      plugins,
      presets,
    },
  }
}

export async function transformEmberSource(code: string, options: TransformEmberSourceOptions): Promise<string> {
  const templatePlugin = await ensureTemplatePlugin()
  const { source, babelOptions } = prepareSourceAndBabelOptions(code, options, templatePlugin)
  const transformed = await transformAsync(source, babelOptions)
  return transformed?.code ?? source
}

export function transformEmberSourceSync(code: string, options: TransformEmberSourceOptions): string {
  if (!cachedTemplatePlugin) {
    throw new Error("Ember transform compiler is not initialized. Call await prepareEmberTransform() first.")
  }
  const { source, babelOptions } = prepareSourceAndBabelOptions(code, options, cachedTemplatePlugin)
  const transformed = transformSync(source, babelOptions)
  return transformed?.code ?? source
}
