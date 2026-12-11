import { describe, expect, it } from "bun:test"
import { spawnSync } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), "..")

function createScratchNodeModules(scratchDir: string): void {
  const scratchNodeModules = join(scratchDir, "node_modules")
  mkdirSync(scratchNodeModules, { recursive: true })
  for (const entry of readdirSync(join(packageDir, "node_modules"))) {
    if (entry === "opentui-ember") continue
    symlinkSync(join(packageDir, "node_modules", entry), join(scratchNodeModules, entry), "dir")
  }
  symlinkSync(packageDir, join(scratchNodeModules, "opentui-ember"), "dir")
}

function runBunScript(code: string, args: string[] = []) {
  const scratchDir = mkdtempSync(join(tmpdir(), "ember-runtime-plugin-test-"))
  try {
    createScratchNodeModules(scratchDir)
    const scriptPath = join(scratchDir, "runner.ts")
    writeFileSync(scriptPath, code)
    return {
      scratchDir,
      result: spawnSync(process.execPath, [scriptPath, ...args], {
        cwd: packageDir,
        encoding: "utf8",
        env: process.env,
      }),
    }
  } finally {
    rmSync(scratchDir, { recursive: true, force: true })
  }
}

/**
 * This test loads the built `dist/index.bun.js`, not `src/`. Fail when that
 * build is missing or older than any file under `src/`, so a stale build
 * cannot run in place of the current source.
 */
function assertDistIsCurrent(): void {
  const distEntry = join(packageDir, "dist/index.bun.js")
  if (!existsSync(distEntry)) {
    throw new Error(`Missing built dist/index.bun.js in ${packageDir}. Run "bun run build" before running this test.`)
  }

  const builtAt = statSync(distEntry).mtimeMs
  const srcDir = join(packageDir, "src")
  const newer = readdirSync(srcDir, { recursive: true, encoding: "utf8" })
    .map((entry) => join(srcDir, entry))
    .filter((file) => {
      const stat = statSync(file)
      return stat.isFile() && stat.mtimeMs > builtAt
    })

  if (newer.length > 0) {
    const listed = newer
      .slice(0, 5)
      .map((file) => `  ${relative(packageDir, file)}`)
      .join("\n")
    const more = newer.length > 5 ? `\n  ...and ${newer.length - 5} more` : ""
    throw new Error(
      `dist/index.bun.js is stale: these files under src/ changed after the last build:\n${listed}${more}\n` +
        `Run "bun run build" before running this test.`,
    )
  }
}

describe("ember runtime plugin support", () => {
  it("loads external .gts modules against host opentui-ember, @opentui/core, and @glimmer/* runtimes", () => {
    assertDistIsCurrent()

    const workRoot = mkdtempSync(join(tmpdir(), "ember-rps-ext-"))
    try {
      const extDir = join(workRoot, "ext")
      const extNodeModules = join(workRoot, "node_modules")
      mkdirSync(extDir, { recursive: true })
      mkdirSync(extNodeModules, { recursive: true })
      symlinkSync(join(packageDir, "node_modules/ember-source"), join(extNodeModules, "ember-source"), "junction")
      cpSync(dirname(require.resolve("@glimmer/component/package.json")), join(extNodeModules, "@glimmer/component"), {
        recursive: true,
      })

      writeFileSync(
        join(extDir, "plugin.gts"),
        `
        import Component from "@glimmer/component"
        import { tracked } from "@glimmer/tracking"
        import * as ember from "opentui-ember"
        import * as components from "opentui-ember/components"
        import * as testUtils from "opentui-ember/test-utils"
        import * as core from "@opentui/core"
        import * as coreTesting from "@opentui/core/testing"
        import { Box, Text } from "opentui-ember"

        export class ExternalWidget extends Component {
          @tracked label = "external-ok"
          <template>
            <Box><Text>{{this.label}}</Text></Box>
          </template>
        }

        export { ember, components, testUtils, core, coreTesting, Component, tracked }
        `,
      )

      const { result } = runBunScript(`
        import * as coreRuntime from "@opentui/core"
        import * as coreTestingRuntime from "@opentui/core/testing"
        import * as emberRuntime from "opentui-ember"
        import * as componentsRuntime from "opentui-ember/components"
        import * as testUtilsRuntime from "opentui-ember/test-utils"
        import Component from "@glimmer/component"
        import { tracked } from "@glimmer/tracking"

        await import("opentui-ember/runtime-plugin-support")

        const ext = await import(${JSON.stringify(join(extDir, "plugin.gts"))})
        const setup = await emberRuntime.testRender(ext.ExternalWidget, { width: 20, height: 4 })
        await setup.renderOnce()
        const frame = setup.captureCharFrame()
        setup.renderer.destroy()
        await setup.renderer.closed

        console.log(JSON.stringify({
          emberMatch:
            typeof emberRuntime.createRenderableComponent === "function" &&
            ext.ember.createRenderableComponent === emberRuntime.createRenderableComponent,
          componentsMatch:
            typeof componentsRuntime.SpanRenderable === "function" &&
            ext.components.SpanRenderable === componentsRuntime.SpanRenderable,
          testUtilsMatch: ext.testUtils.testRender === testUtilsRuntime.testRender,
          coreMatch: ext.core.engine === coreRuntime.engine,
          coreTestingMatch: ext.coreTesting.createTestRenderer === coreTestingRuntime.createTestRenderer,
          componentMatch: ext.Component === Component,
          trackedMatch: ext.tracked === tracked,
          rendered: frame.includes("external-ok"),
        }))
      `)

      if (result.status !== 0) {
        throw new Error(`Runner failed:\n${result.stdout}\n${result.stderr}`)
      }
      expect(JSON.parse(result.stdout.trim())).toEqual({
        emberMatch: true,
        componentsMatch: true,
        testUtilsMatch: true,
        coreMatch: true,
        coreTestingMatch: true,
        componentMatch: true,
        trackedMatch: true,
        rendered: true,
      })
    } finally {
      rmSync(workRoot, { recursive: true, force: true })
    }
  })

  it("supports configure entrypoint with additional host modules, preserve, and rejects incompatible late calls", () => {
    const workRoot = mkdtempSync(join(tmpdir(), "ember-rps-cfg-"))
    try {
      const extPath = join(workRoot, "consumer.ts")
      writeFileSync(
        extPath,
        `
        import * as customHost from "custom-host-mod"
        import * as core from "@opentui/core"
        export { customHost, core }
        `,
      )

      const { result } = runBunScript(`
        import { plugin as registerPlugin } from "bun"
        import * as coreRuntime from "@opentui/core"
        import { resetEmberTransformPluginState } from ${JSON.stringify(join(packageDir, "scripts/ember-plugin.ts"))}
        import { ensureRuntimePluginSupport } from ${JSON.stringify(join(packageDir, "scripts/runtime-plugin-support-configure.ts"))}

        registerPlugin.clearAll()
        resetEmberTransformPluginState()

        const hostMod = { marker: "from-host" }
        const first = ensureRuntimePluginSupport({
          core: coreRuntime,
          additional: { "custom-host-mod": hostMod },
        })
        const second = ensureRuntimePluginSupport({
          core: coreRuntime,
          additional: { "custom-host-mod": hostMod },
        })

        let mismatchMsg = ""
        try {
          ensureRuntimePluginSupport({ preserve: ["@opentui/core"] })
        } catch (err) {
          mismatchMsg = (err as Error).message
        }

        let lateAddMsg = ""
        try {
          ensureRuntimePluginSupport({ additional: { "late-module": { ok: true } } })
        } catch (err) {
          lateAddMsg = (err as Error).message
        }

        const loaded = await import(${JSON.stringify(extPath)})
        console.log(JSON.stringify({
          first,
          second,
          mismatchMsg,
          lateAddMsg,
          customMatch: loaded.customHost.marker === "from-host",
          coreMatch: loaded.core.engine === coreRuntime.engine,
        }))
      `)

      if (result.status !== 0) {
        throw new Error(`Runner failed:\n${result.stdout}\n${result.stderr}`)
      }
      const parsed = JSON.parse(result.stdout.trim())
      expect(parsed.first).toBe(true)
      expect(parsed.second).toBe(false)
      expect(parsed.mismatchMsg).toContain("different preserve options")
      expect(parsed.lateAddMsg).toContain("already installed without late-module")
      expect(parsed.customMatch).toBe(true)
      expect(parsed.coreMatch).toBe(true)
    } finally {
      rmSync(workRoot, { recursive: true, force: true })
    }
  })
})
