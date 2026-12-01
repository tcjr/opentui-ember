import { describe, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { requireNode26 } from "../../../scripts/node26.mjs"
import {
  prepareEmberTransform,
  resolveEmberVirtualImport,
  transformEmberSource,
  transformEmberSourceSync,
} from "../scripts/ember-transform.js"

// Each module-specifier form the transform rewrites, and forms it leaves alone.
const resolvePathCases: [file: string, source: string, expected: string][] = [
  [
    "a.js",
    'import a from "m"; export * from "m"; export { b } from "m"',
    'import a from "m!"; export * from "m!"; export { b } from "m!"',
  ],
  [
    "a.js",
    'require("m"); import("m"); require.resolve("m"); System.import("m"); jest.mock("m")',
    'require("m!"); import("m!"); require.resolve("m!"); System.import("m!"); jest.mock("m!")',
  ],
  [
    "a.js",
    'require.requireActual("m"); require.requireMock("m"); jest.genMockFromModule("m"); jest.unmock("m"); jest.doMock("m"); jest.dontMock("m"); jest.setMock("m"); jest.requireActual("m"); jest.requireMock("m")',
    'require.requireActual("m!"); require.requireMock("m!"); jest.genMockFromModule("m!"); jest.unmock("m!"); jest.doMock("m!"); jest.dontMock("m!"); jest.setMock("m!"); jest.requireActual("m!"); jest.requireMock("m!")',
  ],
  [
    "a.ts",
    'import("m" as const); require("m" satisfies string); require.resolve("m"!); require(<string>"m"); require(("m")); require!("m"!)',
    'import("m"); require("m"); require.resolve("m"); require("m"); require("m!"); require("m!")',
  ],
  ["a.gts", 'const x = require("m" as string); export const A = <template>{{x}}</template>', 'require("m")'],
  ["a.gts", 'const x = require("m"); export const A = <template>{{x}}</template>', 'require("m!")'],
  [
    "a.js",
    'require(x); require(`m`); a.require("m"); require?.("m"); require()',
    'require(x); require(`m`); a.require("m"); require?.("m"); require()',
  ],
  ["a.ts", 'import type { T } from "m"; import { v } from "m"; v', 'import { v } from "m!"; v'],
]

describe("transformEmberSource resolvePath", () => {
  test.each(resolvePathCases)("%s %s", async (file, source, expected) => {
    const output = await transformEmberSource(source, {
      filename: file,
      resolvePath: (s) => (s === "x" ? null : s + "!"),
    })
    expect(output.replace(/;?\n/g, "; ").replace(/; $/, "")).toContain(expected)
  })
})

describe("resolveEmberVirtualImport", () => {
  test("maps core Ember and Glimmer virtual specifiers to ember-source subpaths", () => {
    expect(resolveEmberVirtualImport("@glimmer/tracking")).toBe("ember-source/@glimmer/tracking/index.js")
    expect(resolveEmberVirtualImport("@glimmer/tracking/primitives/cache")).toBe(
      "ember-source/@glimmer/tracking/primitives/cache/index.js",
    )
    expect(resolveEmberVirtualImport("@glimmer/validator")).toBe("ember-source/@glimmer/validator/index.js")
    expect(resolveEmberVirtualImport("@ember/renderer")).toBe("ember-source/@ember/renderer/index.js")
    expect(resolveEmberVirtualImport("@ember/component")).toBe("ember-source/@ember/component/index.js")
    expect(resolveEmberVirtualImport("@ember/component/template-only")).toBe(
      "ember-source/@ember/component/template-only.js",
    )
    expect(resolveEmberVirtualImport("@ember/template-factory")).toBe("ember-source/@ember/template-factory/index.js")
    expect(resolveEmberVirtualImport("@ember/modifier")).toBe("ember-source/@ember/modifier/index.js")
    expect(resolveEmberVirtualImport("@ember/destroyable")).toBe("ember-source/@ember/destroyable/index.js")
    expect(resolveEmberVirtualImport("@ember/owner")).toBe("ember-source/@ember/owner/index.js")
    expect(resolveEmberVirtualImport("@ember/service")).toBe("ember-source/@ember/service/index.js")
    expect(resolveEmberVirtualImport("@glimmer/component")).toBeNull()
    expect(resolveEmberVirtualImport("@opentui/core")).toBeNull()
  })
})

describe("transformEmberSource .gjs and .gts compilation", () => {
  test("compiles template-only .gjs and rewrites Ember virtual imports", async () => {
    const source = `
      const label = "hello";
      export default <template><box>{{label}} {{@name}}</box></template>;
    `
    const output = await transformEmberSource(source, { filename: "greeting.gjs" })

    expect(output).not.toContain("<template>")
    expect(output).toContain("ember-source/@ember/component/index.js")
    expect(output).toContain("ember-source/@ember/template-factory/index.js")
    expect(output).toContain("ember-source/@ember/component/template-only.js")
    expect(output).not.toContain('from "@ember/component"')
    expect(output).not.toContain('from "@ember/template-factory"')
  })

  test("compiles .gts class component with @tracked, @cached, and TypeScript types", async () => {
    const source = `
      import Component from "@glimmer/component"
      import { cached, tracked } from "@glimmer/tracking"
      import type { TemplateOnlyComponent } from "@ember/component/template-only"

      export interface CounterSignature {
        Args: { initial?: number }
      }

      export const Badge: TemplateOnlyComponent<{ Args: { value: number } }> = <template>
        <text>{{@value}}</text>
      </template>

      export default class Counter extends Component<CounterSignature> {
        @tracked count: number = this.args.initial ?? 0

        @cached
        get doubled(): number {
          return this.count * 2
        }

        <template>
          <Badge @value={{this.doubled}} />
        </template>
      }
    `
    const output = await transformEmberSource(source, { filename: "counter.gts" })

    expect(output).not.toContain("<template>")
    expect(output).not.toContain("CounterSignature")
    expect(output).not.toContain(": number")
    expect(output).toContain('from "@glimmer/component"')
    expect(output).toContain('from "ember-source/@glimmer/tracking/index.js"')
    expect(output).toContain('from "ember-source/@ember/component/index.js"')
    expect(output).toContain('from "ember-source/@ember/template-factory/index.js"')
    expect(output).toContain('from "ember-source/@ember/component/template-only.js"')
    expect(output).toContain("setComponentTemplate")
    expect(output).toContain("createTemplateFactory")
    expect(output).toContain("tracked")
    expect(output).toContain("cached")
  })

  test("transformEmberSourceSync matches transformEmberSource after preparation", async () => {
    await prepareEmberTransform()
    const source = `
      import { tracked } from "@glimmer/tracking"
      export class State {
        @tracked value: string = "ok"
      }
      export const View = <template><text>{{@msg}}</text></template>
    `
    const asyncOut = await transformEmberSource(source, { filename: "sync-check.gts" })
    const syncOut = transformEmberSourceSync(source, { filename: "sync-check.gts" })
    expect(syncOut).toBe(asyncOut)
  })

  test("compiled .gjs and .gts modules execute cleanly in plain Node 26 without a loader", async () => {
    const nodePath = requireNode26()
    const tempDir = mkdtempSync(join(import.meta.dir, "ember-node-exec-"))

    try {
      const gjsCompiled = await transformEmberSource(
        `
        export default <template><div>Hello {{@name}}</div></template>
      `,
        { filename: "hello.gjs" },
      )
      const gtsCompiled = await transformEmberSource(
        `
        import { tracked } from "@glimmer/tracking"
        import { renderComponent, renderSettled } from "@ember/renderer"
        import Hello from "./hello.mjs"

        export interface StateModel {
          name: string
        }

        class AppState {
          @tracked name: string = "World"
        }

        export async function runSmoke(container: any): Promise<string[]> {
          const state = new AppState()
          const result = renderComponent(Hello, {
            into: container,
            args: {
              get name() {
                return state.name
              },
            },
          })
          await renderSettled()
          const first = container.textContent
          state.name = "Node26"
          await renderSettled()
          const second = container.textContent
          result.destroy()
          return [first, second]
        }
      `,
        { filename: "smoke.gts" },
      )

      writeFileSync(join(tempDir, "hello.mjs"), gjsCompiled)
      writeFileSync(join(tempDir, "smoke.mjs"), gtsCompiled)
      writeFileSync(
        join(tempDir, "driver.mjs"),
        `
        class MiniNode {
          constructor() {
            this.childNodes = [];
            this.parentNode = null;
          }
          get ownerDocument() { return doc; }
          get firstChild() { return this.childNodes[0] ?? null; }
          get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
          get nextSibling() {
            if (!this.parentNode) return null;
            const i = this.parentNode.childNodes.indexOf(this);
            return this.parentNode.childNodes[i + 1] ?? null;
          }
          get previousSibling() {
            if (!this.parentNode) return null;
            const i = this.parentNode.childNodes.indexOf(this);
            return i > 0 ? this.parentNode.childNodes[i - 1] : null;
          }
          insertBefore(node, ref) {
            if (node.parentNode) node.parentNode.removeChild(node);
            if (node.nodeType === 11) {
              const children = [...node.childNodes];
              for (const child of children) this.insertBefore(child, ref);
              return node;
            }
            node.parentNode = this;
            const idx = ref ? this.childNodes.indexOf(ref) : -1;
            if (idx === -1) this.childNodes.push(node);
            else this.childNodes.splice(idx, 0, node);
            return node;
          }
          appendChild(node) { return this.insertBefore(node, null); }
          removeChild(node) {
            const idx = this.childNodes.indexOf(node);
            if (idx !== -1) this.childNodes.splice(idx, 1);
            node.parentNode = null;
            return node;
          }
          get textContent() {
            return this.childNodes.map((c) => c.textContent).join("");
          }
        }
        class MiniElement extends MiniNode {
          constructor(tag) { super(); this.nodeType = 1; this.tagName = tag; }
          setAttribute() {}
          removeAttribute() {}
        }
        class MiniText extends MiniNode {
          constructor(data) { super(); this.nodeType = 3; this.nodeValue = data; }
          get textContent() { return this.nodeValue; }
          set textContent(v) { this.nodeValue = v; }
        }
        class MiniComment extends MiniNode {
          constructor(data) { super(); this.nodeType = 8; this.nodeValue = data; }
          get textContent() { return ""; }
        }
        class MiniFragment extends MiniNode {
          constructor() { super(); this.nodeType = 11; }
        }
        const doc = {
          createElement(tag) { return new MiniElement(tag); },
          createElementNS(_ns, tag) { return new MiniElement(tag); },
          createTextNode(text) { return new MiniText(text); },
          createComment(text) { return new MiniComment(text); },
          createDocumentFragment() { return new MiniFragment(); },
        };
        globalThis.document = doc;
        globalThis.Element = MiniElement;

        const { runSmoke } = await import("./smoke.mjs");
        const root = doc.createElement("root");
        const out = await runSmoke(root);
        console.log(JSON.stringify(out));
      `,
      )

      const run = spawnSync(nodePath, [join(tempDir, "driver.mjs")], {
        cwd: tempDir,
        encoding: "utf8",
      })
      expect(run.status).toBe(0)
      expect(JSON.parse(run.stdout.trim())).toEqual(["Hello World", "Hello Node26"])
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  test("compiles @tracked declare, @service declare, and plain declare fields in .gts and .ts", async () => {
    const gtsSource = `
      import Component from "@glimmer/component"
      import { tracked } from "@glimmer/tracking"
      import { service } from "@ember/service"

      export class DeclareGts extends Component {
        @tracked declare count: number
        @service declare router: { name: string }
        declare label: string

        <template>
          <text>{{this.label}}:{{this.count}}</text>
        </template>
      }
    `
    const tsSource = `
      import { tracked } from "@glimmer/tracking"
      import { service } from "@ember/service"

      export class DeclareTs {
        @tracked declare count: number
        @service declare router: unknown
        declare tag: string
      }
    `

    const gtsAsync = await transformEmberSource(gtsSource, { filename: "declare-fields.gts" })
    const gtsSync = transformEmberSourceSync(gtsSource, { filename: "declare-fields.gts" })
    expect(gtsSync).toBe(gtsAsync)
    expect(gtsAsync).toContain("DeclareGts")

    const tsAsync = await transformEmberSource(tsSource, { filename: "declare-fields.ts" })
    const tsSync = transformEmberSourceSync(tsSource, { filename: "declare-fields.ts" })
    expect(tsSync).toBe(tsAsync)
    expect(tsAsync).toContain("DeclareTs")

    // Execute compiled .ts class with @tracked declare to verify runtime reactivity works
    const tempDir = mkdtempSync(join(import.meta.dir, "ember-declare-exec-"))
    try {
      const execCompiled = await transformEmberSource(
        `
        import { tracked } from "@glimmer/tracking"
        export class CounterModel {
          @tracked declare count: number
          declare note: string
          constructor(initial: number) {
            this.count = initial
            this.note = "ok"
          }
        }
      `,
        { filename: "model.ts" },
      )
      writeFileSync(join(tempDir, "model.mjs"), execCompiled)
      const { CounterModel } = await import(pathToFileURL(join(tempDir, "model.mjs")).href)
      const model = new CounterModel(3)
      expect(model.count).toBe(3)
      expect(model.note).toBe("ok")
      model.count = 7
      expect(model.count).toBe(7)
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })
})
