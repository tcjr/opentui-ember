import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { runtimeModuleIdForSpecifier } from "@opentui/core/runtime-plugin"
import { requireNode26 } from "../../../scripts/node26.mjs"
import {
  createEmberTransformPlugin,
  ensureEmberTransformPlugin,
  resetEmberTransformPluginState,
} from "../scripts/ember-plugin.js"

type ResolveCallback = (args: { path: string; importer: string }) => unknown | Promise<unknown>
type LoadResult = { contents: string; loader: string } | void
type LoadCallback = (args: { path: string }) => LoadResult | Promise<LoadResult>
type ModuleCallback = () => unknown | Promise<unknown>

type LoadHandler = {
  filter: RegExp
  callback: LoadCallback
}

type MockBuild = {
  onResolve: (args: { filter: RegExp }, callback: ResolveCallback) => void
  onLoad: (args: { filter: RegExp }, callback: LoadCallback) => void
  module: (path: string, callback: ModuleCallback) => void
}

const createMockBuild = (): {
  build: MockBuild
  resolveFilters: RegExp[]
  loadHandlers: LoadHandler[]
  modules: Map<string, ModuleCallback>
} => {
  const resolveFilters: RegExp[] = []
  const loadHandlers: LoadHandler[] = []
  const modules = new Map<string, ModuleCallback>()

  const build: MockBuild = {
    onResolve(args) {
      resolveFilters.push(args.filter)
    },
    onLoad(args, callback) {
      loadHandlers.push({ filter: args.filter, callback })
    },
    module(path, callback) {
      modules.set(path, callback)
    },
  }

  return { build, resolveFilters, loadHandlers, modules }
}

const runLoad = async (handlers: LoadHandler[], path: string): Promise<LoadResult> => {
  for (const handler of handlers) {
    if (!handler.filter.test(path)) continue

    const result = await handler.callback({ path })

    if (result) {
      return result
    }
  }

  return undefined
}

const createTempFile = (filename: string, source: string): { dir: string; path: string; dispose: () => void } => {
  const tempRoot = mkdtempSync(join(import.meta.dir, "ember-plugin-test-"))
  const path = join(tempRoot, filename)
  writeFileSync(path, source)

  return {
    dir: tempRoot,
    path,
    dispose: () => {
      rmSync(tempRoot, { recursive: true, force: true })
    },
  }
}

describe("ember transform plugin", () => {
  beforeEach(() => {
    resetEmberTransformPluginState()
  })

  afterEach(() => {
    resetEmberTransformPluginState()
  })

  it("does not register runtime module resolvers by default", () => {
    const { build, resolveFilters, modules } = createMockBuild()
    createEmberTransformPlugin().setup(build as any)

    expect(resolveFilters).toHaveLength(0)
    expect(modules.size).toBe(0)
  })

  it("compiles .gjs and .gts files and rewrites Ember virtual specifiers", async () => {
    const tempFile = createTempFile(
      "widget.gts",
      [
        'import Component from "@glimmer/component"',
        'import { tracked } from "@glimmer/tracking"',
        "export default class Widget extends Component<{ Args: { label: string } }> {",
        "  @tracked count: number = 1",
        "  <template><text>{{@label}}: {{this.count}}</text></template>",
        "}",
      ].join("\n"),
    )

    try {
      const { build, loadHandlers } = createMockBuild()
      createEmberTransformPlugin().setup(build as any)

      const transformed = await runLoad(loadHandlers, tempFile.path)
      expect(transformed).toBeDefined()
      if (!transformed) throw new Error("Expected transformed output")

      expect(transformed.loader).toBe("js")
      expect(transformed.contents).not.toContain("<template>")
      expect(transformed.contents).toContain("ember-source/@glimmer/tracking/index.js")
      expect(transformed.contents).toContain("ember-source/@ember/component/index.js")
      expect(transformed.contents).toContain("ember-source/@ember/template-factory/index.js")
    } finally {
      tempFile.dispose()
    }
  })

  it("rewrites @glimmer/component virtual imports inside node_modules", async () => {
    const glimmerComponentPath = resolve(import.meta.dir, "../node_modules/@glimmer/component/dist/prod/index.js")
    const { build, loadHandlers } = createMockBuild()
    createEmberTransformPlugin().setup(build as any)

    const transformed = await runLoad(loadHandlers, glimmerComponentPath)
    expect(transformed).toBeDefined()
    if (!transformed) throw new Error("Expected transformed @glimmer/component output")

    expect(transformed.loader).toBe("js")
    expect(transformed.contents).toContain("ember-source/@ember/component/index.js")
    expect(transformed.contents).toContain("ember-source/@ember/destroyable/index.js")
    expect(transformed.contents).toContain("ember-source/@ember/runloop/index.js")
    expect(transformed.contents).toContain("ember-source/@ember/owner/index.js")
  })

  it("applies custom module resolver rewrites when configured", async () => {
    const runtimeCoreModule = runtimeModuleIdForSpecifier("@opentui/core")
    const runtimeFixtureModule = runtimeModuleIdForSpecifier("fixture-sync")

    const tempFile = createTempFile(
      "custom.gts",
      [
        'import { engine } from "@opentui/core"',
        'import { value } from "fixture-sync"',
        "export const View = <template><text>{{if engine value value}}</text></template>",
      ].join("\n"),
    )

    try {
      const { build, loadHandlers } = createMockBuild()

      createEmberTransformPlugin({
        resolvePath(specifier) {
          if (specifier === "@opentui/core") return runtimeCoreModule
          if (specifier === "fixture-sync") return runtimeFixtureModule
          return null
        },
      }).setup(build as any)

      const transformed = await runLoad(loadHandlers, tempFile.path)
      expect(transformed).toBeDefined()
      if (!transformed) throw new Error("Expected transformed output")

      expect(transformed.contents).toContain(runtimeCoreModule)
      expect(transformed.contents).toContain(runtimeFixtureModule)
      expect(transformed.contents).toContain("ember-source/@ember/component/index.js")
      expect(transformed.contents).not.toContain('from "@opentui/core"')
      expect(transformed.contents).not.toContain('from "fixture-sync"')
    } finally {
      tempFile.dispose()
    }
  })

  it("transforms queried .gjs and .gts paths", async () => {
    const tempFile = createTempFile("queried.gjs", "export const View = <template><text>ok</text></template>")

    try {
      const { build, loadHandlers } = createMockBuild()
      createEmberTransformPlugin().setup(build as any)

      const transformed = await runLoad(loadHandlers, `${tempFile.path}?reload=1`)
      expect(transformed).toBeDefined()
      if (!transformed) throw new Error("Expected transformed output")

      expect(transformed.loader).toBe("js")
      expect(transformed.contents).toContain("ember-source/@ember/template-factory/index.js")
    } finally {
      tempFile.dispose()
    }
  })

  it("ignores host project babel config when transforming", async () => {
    const hostile = mkdtempSync(join(import.meta.dir, "ember-plugin-hostile-config-"))
    const gtsPath = join(hostile, "fixture.gts")
    writeFileSync(gtsPath, "export const View = <template><text>ok</text></template>")
    writeFileSync(
      join(hostile, "babel.config.json"),
      JSON.stringify({ plugins: ["nonexistent-plugin-should-never-load"] }),
    )
    writeFileSync(join(hostile, ".babelrc.json"), JSON.stringify({ plugins: ["another-nonexistent-plugin"] }))

    const prev = process.cwd()
    try {
      process.chdir(hostile)

      const { build, loadHandlers } = createMockBuild()
      createEmberTransformPlugin().setup(build as any)

      const transformed = await runLoad(loadHandlers, gtsPath)
      expect(transformed).toBeDefined()
      if (!transformed) throw new Error("Expected transformed output")
      expect(transformed.loader).toBe("js")
      expect(transformed.contents).toContain("ember-source/@ember/template-factory/index.js")
    } finally {
      process.chdir(prev)
      rmSync(hostile, { recursive: true, force: true })
    }
  })

  it("ensures plugin installs idempotently", () => {
    const { build, loadHandlers } = createMockBuild()
    // Ensure global state API returns true on first call, false on subsequent calls.
    expect(ensureEmberTransformPlugin()).toBe(true)
    expect(ensureEmberTransformPlugin()).toBe(false)
    createEmberTransformPlugin().setup(build as any)
    expect(loadHandlers.length).toBeGreaterThan(0)
  })

  it("executes raw .gjs and .gts components with @tracked in both Bun and Node 26 (via node-loader.ts)", () => {
    const nodePath = requireNode26()
    const tempDir = mkdtempSync(join(import.meta.dir, "ember-dual-runtime-"))

    try {
      writeFileSync(
        join(tempDir, "badge.gjs"),
        `
        export default <template><span>[{{@tag}}]</span></template>
      `,
      )

      writeFileSync(
        join(tempDir, "counter.gts"),
        `
        import Component from "@glimmer/component"
        import { cached, tracked } from "@glimmer/tracking"
        import Badge from "./badge.gjs"

        export interface CounterArgs {
          Args: {
            initial: number
          }
        }

        export class CounterState {
          @tracked count: number
          constructor(initial: number) {
            this.count = initial
          }
        }

        export default class Counter extends Component<CounterArgs> {
          @tracked multiplier: number = 2

          @cached
          get label(): string {
            return \`v=\${this.args.initial * this.multiplier}\`
          }

          <template>
            <div>{{this.label}}<Badge @tag={{@initial}} /></div>
          </template>
        }
      `,
      )

      writeFileSync(
        join(tempDir, "entry.ts"),
        `
        import { renderComponent, renderSettled } from "@ember/renderer"
        import Counter, { CounterState } from "./counter.gts"

        class MiniNode {
          childNodes: MiniNode[] = []
          parentNode: MiniNode | null = null
          get ownerDocument() { return doc }
          get firstChild() { return this.childNodes[0] ?? null }
          get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null }
          get nextSibling(): MiniNode | null {
            if (!this.parentNode) return null
            const i = this.parentNode.childNodes.indexOf(this)
            return this.parentNode.childNodes[i + 1] ?? null
          }
          get previousSibling(): MiniNode | null {
            if (!this.parentNode) return null
            const i = this.parentNode.childNodes.indexOf(this)
            return i > 0 ? this.parentNode.childNodes[i - 1] ?? null : null
          }
          insertBefore(node: any, ref: any) {
            if (node.parentNode) node.parentNode.removeChild(node)
            if (node.nodeType === 11) {
              for (const child of [...node.childNodes]) this.insertBefore(child, ref)
              return node
            }
            node.parentNode = this
            const idx = ref ? this.childNodes.indexOf(ref) : -1
            if (idx === -1) this.childNodes.push(node)
            else this.childNodes.splice(idx, 0, node)
            return node
          }
          appendChild(node: any) { return this.insertBefore(node, null) }
          removeChild(node: any) {
            const idx = this.childNodes.indexOf(node)
            if (idx !== -1) this.childNodes.splice(idx, 1)
            node.parentNode = null
            return node
          }
          get textContent(): string {
            return this.childNodes.map((c) => c.textContent).join("")
          }
        }
        class MiniElement extends MiniNode {
          nodeType = 1
          tagName: string
          constructor(tag: string) { super(); this.tagName = tag }
          setAttribute() {}
          removeAttribute() {}
        }
        class MiniText extends MiniNode {
          nodeType = 3
          nodeValue: string
          constructor(data: string) { super(); this.nodeValue = data }
          override get textContent() { return this.nodeValue }
          override set textContent(v: string) { this.nodeValue = v }
        }
        class MiniComment extends MiniNode {
          nodeType = 8
          nodeValue: string
          constructor(data: string) { super(); this.nodeValue = data }
          override get textContent() { return "" }
        }
        class MiniFragment extends MiniNode {
          nodeType = 11
        }
        const doc = {
          createElement(tag: string) { return new MiniElement(tag) },
          createElementNS(_ns: string, tag: string) { return new MiniElement(tag) },
          createTextNode(text: string) { return new MiniText(text) },
          createComment(text: string) { return new MiniComment(text) },
          createDocumentFragment() { return new MiniFragment() },
        }
        ;(globalThis as any).document = doc
        ;(globalThis as any).Element = MiniElement

        const root = doc.createElement("root")
        const state = new CounterState(3)
        const result = renderComponent(Counter as any, {
          into: root as any,
          args: {
            get initial() {
              return state.count
            },
          },
        })
        await renderSettled()
        const first = root.textContent
        state.count = 5
        await renderSettled()
        const second = root.textContent
        result.destroy()
        console.log(JSON.stringify([first, second]))
      `,
      )

      const packageRoot = resolve(import.meta.dir, "..")

      const bunRun = spawnSync(
        process.execPath,
        ["--preload", join(packageRoot, "scripts/preload.ts"), join(tempDir, "entry.ts")],
        {
          cwd: packageRoot,
          encoding: "utf8",
        },
      )
      expect(bunRun.status).toBe(0)
      expect(JSON.parse(bunRun.stdout.trim())).toEqual(["v=6[3]", "v=10[5]"])

      const nodeRun = spawnSync(
        nodePath,
        ["--import", join(packageRoot, "scripts/node-loader.ts"), join(tempDir, "entry.ts")],
        {
          cwd: packageRoot,
          encoding: "utf8",
        },
      )
      expect(nodeRun.status).toBe(0)
      expect(JSON.parse(nodeRun.stdout.trim())).toEqual(["v=6[3]", "v=10[5]"])
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })
})
