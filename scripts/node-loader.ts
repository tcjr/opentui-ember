import { existsSync, readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import { extname } from "node:path"
import { fileURLToPath } from "node:url"
import type * as EmberTransformModule from "./ember-transform.js"

const glimmerComponentPattern = /[/\\]node_modules[/\\]@glimmer[/\\]component[/\\]dist[/\\].*\.js$/
const nodeModulesPattern = /[/\\]node_modules[/\\]/
const gjsGtsPattern = /\.g[jt]s$/
const tsPattern = /\.[cm]?ts$/

let transformApi: typeof EmberTransformModule | null = null

registerHooks({
  resolve(specifier, context, nextResolve) {
    // Allow ember-transform.js -> ember-transform.ts when running directly from source via Node 26 TS stripping.
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && specifier.endsWith(".js")) {
      try {
        return nextResolve(specifier, context)
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === "ERR_MODULE_NOT_FOUND") {
          const tsSpecifier = `${specifier.slice(0, -3)}.ts`
          if (context.parentURL?.startsWith("file:")) {
            const candidate = new URL(tsSpecifier, context.parentURL)
            if (existsSync(candidate)) {
              return nextResolve(candidate.href, context)
            }
          }
        }
        throw error
      }
    }

    if (transformApi) {
      const virtualTarget = transformApi.resolveEmberVirtualImport(specifier)
      if (virtualTarget) {
        try {
          return nextResolve(virtualTarget, context)
        } catch (error) {
          if ((error as NodeJS.ErrnoException)?.code === "ERR_MODULE_NOT_FOUND") {
            return nextResolve(virtualTarget, { ...context, parentURL: import.meta.url })
          }
          throw error
        }
      }

      if (specifier === "@glimmer/component" || specifier.startsWith("ember-source/")) {
        try {
          return nextResolve(specifier, context)
        } catch (error) {
          if ((error as NodeJS.ErrnoException)?.code === "ERR_MODULE_NOT_FOUND") {
            return nextResolve(specifier, { ...context, parentURL: import.meta.url })
          }
          throw error
        }
      }
    }

    return nextResolve(specifier, context)
  },

  load(url, context, nextLoad) {
    if (!transformApi || !url.startsWith("file:")) {
      return nextLoad(url, context)
    }

    const cleanUrl = url.split(/[?#]/, 1)[0] ?? url
    const filename = fileURLToPath(cleanUrl)
    const ext = extname(filename)

    if (gjsGtsPattern.test(filename)) {
      const source = readFileSync(filename, "utf8")
      const compiled = transformApi.transformEmberSourceSync(source, { filename })
      return {
        format: "module",
        source: compiled,
        shortCircuit: true,
      }
    }

    if (glimmerComponentPattern.test(filename)) {
      const source = readFileSync(filename, "utf8")
      const compiled = transformApi.transformEmberSourceSync(source, { filename })
      return {
        format: "module",
        source: compiled,
        shortCircuit: true,
      }
    }

    if (!nodeModulesPattern.test(filename) && (tsPattern.test(filename) || ext === ".js" || ext === ".mjs")) {
      const source = readFileSync(filename, "utf8")
      if (
        /@(?:ember|glimmer)\//.test(source) ||
        /(?:^|[\s;{])@(?:tracked|cached|service|action)\b/m.test(source) ||
        source.includes("@ember/template-compil")
      ) {
        const compiled = transformApi.transformEmberSourceSync(source, { filename })
        return {
          format: "module",
          source: compiled,
          shortCircuit: true,
        }
      }
    }

    return nextLoad(url, context)
  },
})

const mod = (await import("./ember-transform.js")) as typeof EmberTransformModule
await mod.prepareEmberTransform()
transformApi = mod
