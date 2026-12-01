import { plugin as registerBunPlugin } from "bun"
import * as coreRuntime from "@opentui/core"
import {
  createRuntimePlugin,
  isCoreRuntimeModuleSpecifier,
  runtimeModuleIdForSpecifier,
  type RuntimeModuleEntry,
  type RuntimePluginRewriteOptions,
  type RuntimeSpecifierPreserve,
} from "@opentui/core/runtime-plugin"
import { ensureEmberTransformPlugin } from "./ember-plugin.js"

const runtimePluginSupportInstalledKey = Symbol.for("opentui.ember.runtime-plugin-support")

export interface EmberRuntimePluginSupportOptions {
  additional?: Record<string, RuntimeModuleEntry>
  core?: RuntimeModuleEntry
  preserve?: RuntimeSpecifierPreserve
  rewrite?: RuntimePluginRewriteOptions
}

interface RuntimePluginSupportInstall {
  specifiers: ReadonlySet<string>
  core: RuntimeModuleEntry
  preserveKey: PreserveKey
  rewriteKey: string
}

type PreserveKey = string | ((specifier: string) => boolean) | undefined

type RuntimePluginSupportState = typeof globalThis & {
  [runtimePluginSupportInstalledKey]?: RuntimePluginSupportInstall
}

const defaultRuntimeModules: Record<string, RuntimeModuleEntry> = {
  "@opentui/ember": () => import("@opentui/ember") as Promise<Record<string, unknown>>,
  "@opentui/ember/components": () => import("@opentui/ember/components") as Promise<Record<string, unknown>>,
  "@opentui/ember/test-utils": () => import("@opentui/ember/test-utils") as Promise<Record<string, unknown>>,
  "@glimmer/component": () => import("@glimmer/component") as Promise<Record<string, unknown>>,
  "@glimmer/tracking": () => import("@glimmer/tracking") as Promise<Record<string, unknown>>,
  "@glimmer/validator": () => import("@glimmer/validator") as Promise<Record<string, unknown>>,
  "@ember/component": () => import("@ember/component") as Promise<Record<string, unknown>>,
  "@ember/component/template-only": () =>
    import("@ember/component/template-only") as unknown as Promise<Record<string, unknown>>,
  "@ember/destroyable": () => import("@ember/destroyable") as Promise<Record<string, unknown>>,
  "@ember/helper": () => import("@ember/helper") as Promise<Record<string, unknown>>,
  "@ember/modifier": () => import("@ember/modifier") as Promise<Record<string, unknown>>,
  "@ember/owner": () => import("@ember/owner") as Promise<Record<string, unknown>>,
  "@ember/renderer": () => import("@ember/renderer") as Promise<Record<string, unknown>>,
  "@ember/runloop": () => import("@ember/runloop") as Promise<Record<string, unknown>>,
  "@ember/service": () => import("@ember/service") as Promise<Record<string, unknown>>,
  "@ember/template-factory": () => import("@ember/template-factory") as Promise<Record<string, unknown>>,
}

function normalizeRewriteKey(rewrite: RuntimePluginRewriteOptions | undefined): string {
  return `${rewrite?.nodeModulesRuntimeSpecifiers ?? true}:${rewrite?.nodeModulesBareSpecifiers ?? false}`
}

function normalizePreserveKey(preserve: RuntimeSpecifierPreserve | undefined): PreserveKey {
  if (preserve === undefined || typeof preserve === "function") {
    return preserve
  }

  const specifiers = [...new Set(preserve)].sort()
  return specifiers.length > 0 ? JSON.stringify(specifiers) : undefined
}

function createRuntimeModules(options?: EmberRuntimePluginSupportOptions): Record<string, RuntimeModuleEntry> {
  return {
    ...defaultRuntimeModules,
    ...(options?.additional ?? {}),
  }
}

function assertCompatibleInstall(
  install: RuntimePluginSupportInstall,
  modules: Record<string, RuntimeModuleEntry>,
  options?: EmberRuntimePluginSupportOptions,
): void {
  for (const specifier of Object.keys(modules)) {
    if (!install.specifiers.has(specifier)) {
      throw new Error(
        `OpenTUI Ember runtime plugin support is already installed without ${specifier}. Call ensureRuntimePluginSupport({ additional }) from @opentui/ember/runtime-plugin-support/configure before importing @opentui/ember/runtime-plugin-support.`,
      )
    }
  }

  if (options?.core && options.core !== install.core) {
    throw new Error("OpenTUI Ember runtime plugin support is already installed with a different core runtime module.")
  }

  if (options?.preserve && normalizePreserveKey(options.preserve) !== install.preserveKey) {
    throw new Error("OpenTUI Ember runtime plugin support is already installed with different preserve options.")
  }

  if (options?.rewrite && normalizeRewriteKey(options.rewrite) !== install.rewriteKey) {
    throw new Error("OpenTUI Ember runtime plugin support is already installed with different rewrite options.")
  }
}

export function ensureRuntimePluginSupport(options: EmberRuntimePluginSupportOptions = {}): boolean {
  const state = globalThis as RuntimePluginSupportState
  const modules = createRuntimeModules(options)
  const core = options.core ?? (coreRuntime as Record<string, unknown>)
  const rewriteKey = normalizeRewriteKey(options.rewrite)

  const install = state[runtimePluginSupportInstalledKey]
  if (install) {
    assertCompatibleInstall(install, modules, options)
    return false
  }

  ensureEmberTransformPlugin({
    resolvePath(specifier) {
      if (!isCoreRuntimeModuleSpecifier(specifier) && !modules[specifier]) {
        return null
      }

      return runtimeModuleIdForSpecifier(specifier)
    },
  })

  registerBunPlugin(
    createRuntimePlugin({
      core,
      additional: modules,
      preserve: options.preserve,
      rewrite: options.rewrite,
    }),
  )

  state[runtimePluginSupportInstalledKey] = {
    specifiers: new Set(Object.keys(modules)),
    core,
    preserveKey: normalizePreserveKey(options.preserve),
    rewriteKey,
  }
  return true
}
