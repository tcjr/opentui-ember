import { afterEach, describe, expect, test } from "bun:test"
import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { setComponentTemplate } from "@ember/component"
import templateOnly from "@ember/component/template-only"
import { registerDestructor } from "@ember/destroyable"
import type Owner from "@ember/owner"
import { service } from "@ember/service"
import { precompileTemplate } from "@ember/template-compilation"
import {
  ASCIIFontRenderable,
  BoxRenderable,
  createTimeline,
  ImageRenderable,
  InputRenderable,
  LineNumberRenderable,
  TabSelectRenderable,
  TextareaRenderable,
  TextNodeRenderable,
  TextRenderable,
  type CliRenderer,
} from "@opentui/core"
import { createTestRenderer, ManualClock } from "@opentui/core/testing"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { baseComponents, extend, getComponentCatalogue } from "../../../components.js"
import { on } from "../../../index.js"
import { transformEmberSource } from "../../../scripts/ember-transform.js"
import {
  createRoot,
  getDocument,
  getRenderContext,
  getRenderer,
  render,
  settled,
  type RendererService,
} from "../../runtime/index.js"
import { testRender } from "../../testing.js"
import { OpenTUIComment, OpenTUIDocument, OpenTUIElement, OpenTUITextNode, pushGlobalDocument } from "../index.js"

const activeRenderers: CliRenderer[] = []

function trackRenderer<T extends CliRenderer>(renderer: T): T {
  activeRenderers.push(renderer)
  return renderer
}

afterEach(async () => {
  while (activeRenderers.length > 0) {
    const renderer = activeRenderers.pop()!
    if (!renderer.isDestroyed) {
      renderer.destroy()
    }
    await renderer.closed
  }
})

describe("Milestone 2: @opentui/ember DOM facade, catalogue, props, and runtime", () => {
  test("catalogue includes all 14 renderables, 8 text modifiers, and kebab/snake aliases", () => {
    const catalogue = getComponentCatalogue()
    const expectedKeys = [
      "box",
      "text",
      "code",
      "diff",
      "markdown",
      "input",
      "select",
      "textarea",
      "scrollbox",
      "ascii-font",
      "ascii_font",
      "tab-select",
      "tab_select",
      "line-number",
      "line_number",
      "image",
      "video",
      "span",
      "br",
      "b",
      "strong",
      "i",
      "em",
      "u",
      "a",
    ] as const

    for (const key of expectedKeys) {
      expect(catalogue[key]).toBeDefined()
      expect(baseComponents[key]).toBeDefined()
    }
    expect(catalogue["ascii-font"]).toBe(ASCIIFontRenderable)
    expect(catalogue.ascii_font).toBe(ASCIIFontRenderable)
    expect(catalogue["tab-select"]).toBe(TabSelectRenderable)
    expect(catalogue.tab_select).toBe(TabSelectRenderable)
    expect(catalogue["line-number"]).toBe(LineNumberRenderable)
    expect(catalogue.line_number).toBe(LineNumberRenderable)
  })

  test("extend() registers custom renderables and mounts them in lowercase templates", async () => {
    class CustomCardRenderable extends BoxRenderable {}
    extend({ "custom-card": CustomCardRenderable })

    const App = setComponentTemplate(
      precompileTemplate(`<custom-card border><text>Extended</text></custom-card>`, { strictMode: true }),
      templateOnly(),
    )

    const setup = await testRender(App, { width: 20, height: 5 })
    trackRenderer(setup.renderer)
    await setup.renderOnce()

    const rootChildren = setup.renderer.root.getChildren()
    expect(rootChildren.length).toBe(1)
    expect(rootChildren[0]).toBeInstanceOf(CustomCardRenderable)
    expect((rootChildren[0] as BoxRenderable).border).toBe(true)
    expect(setup.captureCharFrame()).toContain("Extended")
  })

  test("mounts compiled .gjs and .gts components via testRender, createRoot, and render", async () => {
    const tempDir = mkdtempSync(join(import.meta.dir, "ember-m2-gjs-gts-"))
    try {
      const gjsCode = await transformEmberSource(
        `
        import Component from "@glimmer/component"
        import { tracked } from "@glimmer/tracking"
        export default class GjsBadge extends Component {
          @tracked label = "from-gjs"
          <template>
            <box border>
              <text>{{this.label}}</text>
            </box>
          </template>
        }
        `,
        { filename: "badge.gjs" },
      )

      const gtsCode = await transformEmberSource(
        `
        import Component from "@glimmer/component"
        import { tracked } from "@glimmer/tracking"

        export interface GreetingArgs {
          Args: { name: string }
        }

        export default class GtsGreeting extends Component<GreetingArgs> {
          @tracked suffix: string = "!"
          <template>
            <text>Hi {{@name}}{{this.suffix}}</text>
          </template>
        }
        `,
        { filename: "greeting.gts" },
      )

      writeFileSync(join(tempDir, "badge.mjs"), gjsCode)
      writeFileSync(join(tempDir, "greeting.mjs"), gtsCode)

      const { default: GjsBadge } = await import(pathToFileURL(join(tempDir, "badge.mjs")).href)
      const { default: GtsGreeting } = await import(pathToFileURL(join(tempDir, "greeting.mjs")).href)

      const setup1 = await testRender(GjsBadge, { width: 20, height: 5 })
      trackRenderer(setup1.renderer)
      await setup1.renderOnce()
      expect(setup1.captureCharFrame()).toContain("from-gjs")

      const setup2 = await createTestRenderer({ width: 20, height: 3 })
      trackRenderer(setup2.renderer)
      const root = createRoot(setup2.renderer)
      root.render(GtsGreeting, { name: "Ember" })
      root.render(GtsGreeting, { name: "ReRendered" })
      await settled()
      await setup2.renderOnce()
      expect(setup2.captureCharFrame()).toContain("Hi ReRendered!")

      const setup3 = await createTestRenderer({ width: 20, height: 3 })
      trackRenderer(setup3.renderer)
      await render(GtsGreeting, setup3.renderer, { args: { name: "RenderFn" } })
      await setup3.renderOnce()
      expect(setup3.captureCharFrame()).toContain("Hi RenderFn!")

      // Verify root.render() cleans up partially mounted children on mount throw and allows retry
      const setupRetry = await createTestRenderer({ width: 20, height: 3 })
      trackRenderer(setupRetry.renderer)
      let shouldFailMount = true
      class PartialThrow extends Component {
        get label(): string {
          if (shouldFailMount) {
            throw new Error("partial-mount-boom")
          }
          return "Recovered"
        }
        static {
          setComponentTemplate(precompileTemplate(`<box><text>{{this.label}}</text></box>`, { strictMode: true }), this)
        }
      }
      const retryRoot = createRoot(setupRetry.renderer)
      expect(() => retryRoot.render(PartialThrow)).toThrow("partial-mount-boom")
      expect(setupRetry.renderer.root.getChildren()).toHaveLength(0)

      shouldFailMount = false
      retryRoot.render(PartialThrow)
      await settled()
      await setupRetry.renderOnce()
      expect(setupRetry.captureCharFrame()).toContain("Recovered")
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  test("provides OpenTUIOwner, RendererService, getRenderer, getRenderContext, and getDocument", async () => {
    let observedRenderer: CliRenderer | undefined
    let observedCtx: unknown
    let observedDoc: OpenTUIDocument | undefined
    let serviceRenderer: CliRenderer | undefined

    class OwnerCheck extends Component {
      @service("opentui-renderer") openTuiRenderer!: RendererService

      constructor(owner: Owner, args: Record<string, never>) {
        super(owner, args)
        observedRenderer = getRenderer(this)
        observedCtx = getRenderContext(this)
        observedDoc = getDocument(this)
        serviceRenderer = this.openTuiRenderer.renderer
      }

      static {
        setComponentTemplate(precompileTemplate(`<text>owner-ok</text>`, { strictMode: true }), this)
      }
    }

    const setup = await testRender(OwnerCheck, { width: 20, height: 3 })
    trackRenderer(setup.renderer)
    expect(observedRenderer).toBe(setup.renderer)
    expect(observedCtx).toBe(setup.renderer)
    expect(observedDoc).toBeInstanceOf(OpenTUIDocument)
    expect(observedDoc?.renderContext).toBe(setup.renderer)
    expect(serviceRenderer).toBe(setup.renderer)

    // Verify pushGlobalDocument restores the previous document and handles out-of-order pops cleanly
    const tempSetup = await createTestRenderer({ width: 10, height: 2 })
    trackRenderer(tempSetup.renderer)
    const tempSetup2 = await createTestRenderer({ width: 10, height: 2 })
    trackRenderer(tempSetup2.renderer)
    const tempDoc1 = new OpenTUIDocument(tempSetup.renderer)
    const tempDoc2 = new OpenTUIDocument(tempSetup2.renderer)
    const restore1 = pushGlobalDocument(tempDoc1)
    expect((globalThis as { document?: unknown }).document).toBe(tempDoc1)
    const restore2 = pushGlobalDocument(tempDoc2)
    expect((globalThis as { document?: unknown }).document).toBe(tempDoc2)
    // Pop earlier doc first (out-of-order): top remains tempDoc2
    restore1()
    expect((globalThis as { document?: unknown }).document).toBe(tempDoc2)
    // Double-pop is idempotent
    restore1()
    expect((globalThis as { document?: unknown }).document).toBe(tempDoc2)
    // Pop top doc: restores observedDoc (never the already-popped tempDoc1)
    restore2()
    expect((globalThis as { document?: unknown }).document).toBe(observedDoc)
  })

  test("pushGlobalDocument handles configurable getter-only and readonly document descriptors", async () => {
    const setup = await createTestRenderer({ width: 10, height: 2 })
    trackRenderer(setup.renderer)
    const doc = new OpenTUIDocument(setup.renderer)
    const g = globalThis as Record<string | symbol, unknown>
    const stackKey = Symbol.for("@opentui/ember/dom-document-stack")
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document")

    try {
      const hostGetterDoc = { marker: "host-getter" }
      const getter = () => hostGetterDoc
      Object.defineProperty(globalThis, "document", { get: getter, enumerable: true, configurable: true })

      const restoreGetter = pushGlobalDocument(doc)
      expect(g.document).toBe(doc)
      restoreGetter()
      const restoredGetterDesc = Object.getOwnPropertyDescriptor(globalThis, "document")
      expect(restoredGetterDesc?.get).toBe(getter)
      expect(g.document).toBe(hostGetterDoc)
      expect(g[stackKey]).toBeUndefined()

      const hostReadonlyDoc = { marker: "host-readonly" }
      Object.defineProperty(globalThis, "document", {
        value: hostReadonlyDoc,
        writable: false,
        enumerable: true,
        configurable: true,
      })

      const restoreReadonly = pushGlobalDocument(doc)
      expect(g.document).toBe(doc)
      restoreReadonly()
      const restoredReadonlyDesc = Object.getOwnPropertyDescriptor(globalThis, "document")
      expect(restoredReadonlyDesc?.value).toBe(hostReadonlyDoc)
      expect(restoredReadonlyDesc?.writable).toBe(false)
      expect(restoredReadonlyDesc?.configurable).toBe(true)
      expect(g[stackKey]).toBeUndefined()
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, "document", originalDescriptor)
      } else {
        delete g.document
      }
    }
  })

  test("handles comment anchors for {{#if}} and {{#each}} without adding comments to BaseRenderable", async () => {
    class ControlFlowState {
      @tracked showMiddle = false
      @tracked items: Array<{ id: string; label: string }> = [
        { id: "a", label: "First" },
        { id: "b", label: "Third" },
      ]
    }
    const state = new ControlFlowState()

    class ControlFlowComp extends Component {
      state = state
      static {
        setComponentTemplate(
          precompileTemplate(
            `
            <box id="container" flexDirection="column">
              <text id="head">Head</text>
              {{#if this.state.showMiddle}}
                <text id="mid">Middle</text>
              {{/if}}
              {{#each this.state.items key="id" as |item|}}
                <text id={{item.id}}>{{item.label}}</text>
              {{/each}}
              <text id="tail">Tail</text>
            </box>
            `,
            { strictMode: true },
          ),
          this,
        )
      }
    }

    const setup = await testRender(ControlFlowComp, { width: 20, height: 10 })
    trackRenderer(setup.renderer)
    const container = setup.renderer.root.getRenderable("container") as BoxRenderable
    expect(container.getChildren().map((c) => c.id)).toEqual(["head", "a", "b", "tail"])

    // Toggle {{#if}} on: inserts "mid" strictly between "head" and "a" using comment anchor
    state.showMiddle = true
    await settled()
    expect(container.getChildren().map((c) => c.id)).toEqual(["head", "mid", "a", "b", "tail"])

    // Reorder and insert in {{#each}}
    state.items = [
      { id: "b", label: "Third" },
      { id: "c", label: "Inserted" },
      { id: "a", label: "First" },
    ]
    await settled()
    expect(container.getChildren().map((c) => c.id)).toEqual(["head", "mid", "b", "c", "a", "tail"])

    // Toggle {{#if}} off
    state.showMiddle = false
    await settled()
    expect(container.getChildren().map((c) => c.id)).toEqual(["head", "b", "c", "a", "tail"])

    await setup.renderOnce()
    const frame = setup.captureCharFrame()
    expect(frame).toContain("Head")
    expect(frame).toContain("Inserted")
    expect(frame).toContain("Tail")

    // Also verify {{#if}} inside <text> with sibling <b> nodes anchors accurately
    class TextIfState {
      @tracked showMid = false
    }
    const textIfState = new TextIfState()
    class TextIfComp extends Component {
      state = textIfState
      static {
        setComponentTemplate(
          precompileTemplate(`<text>Head{{#if this.state.showMid}}<b>-Mid</b>{{/if}}<b>-Tail</b></text>`, {
            strictMode: true,
          }),
          this,
        )
      }
    }
    const textSetup = await testRender(TextIfComp, { width: 25, height: 2 })
    trackRenderer(textSetup.renderer)
    await textSetup.renderOnce()
    expect(textSetup.captureCharFrame().trim()).toBe("Head-Tail")

    textIfState.showMid = true
    await settled()
    await textSetup.renderOnce()
    expect(textSetup.captureCharFrame().trim()).toBe("Head-Mid-Tail")

    textIfState.showMid = false
    await settled()
    await textSetup.renderOnce()
    expect(textSetup.captureCharFrame().trim()).toBe("Head-Tail")
  })

  test("DOM reparenting keeps BaseRenderable alive; true removal schedules deferred destroyRecursively()", async () => {
    const setup = await createTestRenderer({ width: 30, height: 10 })
    trackRenderer(setup.renderer)
    const doc = new OpenTUIDocument(setup.renderer)

    const parentA = doc.createElement("box")
    const parentB = doc.createElement("box")
    const child = doc.createElement("box")
    const childText = doc.createElement("text")
    const textContent = doc.createTextNode("Moved")
    childText.appendChild(textContent)
    child.appendChild(childText)
    parentA.appendChild(child)

    const rootEl = doc.wrapRootRenderable(setup.renderer.root)
    rootEl.appendChild(parentA)
    rootEl.appendChild(parentB)

    const childRenderable = child.renderable as BoxRenderable
    const childTextRenderable = childText.renderable as TextRenderable
    expect(childRenderable.parent).toBe(parentA.renderable as BoxRenderable)
    expect(childRenderable.isDestroyed).toBe(false)

    // Move from parentA to parentB before a comment anchor
    const anchor = doc.createComment("anchor")
    const afterBox = doc.createElement("box")
    parentB.appendChild(anchor)
    parentB.appendChild(afterBox)
    parentB.insertBefore(child, anchor)

    expect(childRenderable.parent).toBe(parentB.renderable as BoxRenderable)
    expect(parentB.renderable!.getChildren()).toEqual([childRenderable, afterBox.renderable!])

    await Promise.resolve()
    expect(childRenderable.isDestroyed).toBe(false)
    expect(childTextRenderable.isDestroyed).toBe(false)

    // True removal detaches synchronously and destroys on microtask
    parentB.removeChild(child)
    expect(childRenderable.parent).toBeNull()
    expect(childRenderable.isDestroyed).toBe(false)

    await Promise.resolve()
    expect(childRenderable.isDestroyed).toBe(true)
    expect(childTextRenderable.isDestroyed).toBe(true)
  })

  test("reordering keyed {{#each}} items preserves existing BaseRenderable instances without destroying them", async () => {
    class ListState {
      @tracked items = [
        { id: "first", label: "One" },
        { id: "second", label: "Two" },
      ]
    }
    const state = new ListState()

    class ListComp extends Component {
      state = state
      static {
        setComponentTemplate(
          precompileTemplate(
            `
            <box id="list">
              {{#each this.state.items key="id" as |item|}}
                <box id={{item.id}}><text>{{item.label}}</text></box>
              {{/each}}
            </box>
            `,
            { strictMode: true },
          ),
          this,
        )
      }
    }

    const setup = await testRender(ListComp, { width: 20, height: 6 })
    trackRenderer(setup.renderer)
    const list = setup.renderer.root.getRenderable("list") as BoxRenderable
    const beforeFirst = list.getRenderable("first")!
    const beforeSecond = list.getRenderable("second")!

    state.items = [
      { id: "second", label: "Two" },
      { id: "first", label: "One" },
    ]
    await settled()

    expect(list.getChildren().map((c) => c.id)).toEqual(["second", "first"])
    expect(list.getRenderable("first")).toBe(beforeFirst)
    expect(list.getRenderable("second")).toBe(beforeSecond)
    expect(beforeFirst.isDestroyed).toBe(false)
    expect(beforeSecond.isDestroyed).toBe(false)
  })

  test("enforces text & whitespace semantics inside layout containers and <text> containers", async () => {
    // 1. Non-whitespace orphan text inside <box> throws
    const OrphanText = setComponentTemplate(
      precompileTemplate(`<box>Not inside text</box>`, { strictMode: true }),
      templateOnly(),
    )
    await expect(testRender(OrphanText, { width: 20, height: 5 })).rejects.toThrow(
      /Text must be created inside of a <Text> \/ <text> component/,
    )

    // 2. Text modifier <span> outside <text> throws
    const OrphanSpan = setComponentTemplate(
      precompileTemplate(`<box><span>Orphan span</span></box>`, { strictMode: true }),
      templateOnly(),
    )
    await expect(testRender(OrphanSpan, { width: 20, height: 5 })).rejects.toThrow(
      /Text must be created inside of a <Text> \/ <text> component/,
    )

    // 3. Dynamic orphan text update inside <box> throws
    const setupDoc = await createTestRenderer({ width: 20, height: 5 })
    trackRenderer(setupDoc.renderer)
    const doc = new OpenTUIDocument(setupDoc.renderer)
    const box = doc.createElement("box")
    const dynText = doc.createTextNode("")
    box.appendChild(dynText)
    expect(() => {
      dynText.nodeValue = "oops"
    }).toThrow(/Text must be created inside of a <Text> \/ <text> component/)

    // 4. Formatted multi-line <box> ignores whitespace-only nodes; <text> preserves inline spaces, <br>, and dynamic \n
    class TextSemanticsComp extends Component {
      dynamicLine = "Dynamic A\nDynamic B"
      static {
        setComponentTemplate(
          precompileTemplate(
            `
            <box flexDirection="column">
              <text>
                <b>Bold</b> and <i>Italic</i>
              </text>
              <text>
                Line 1
                <br />
                Line 2
              </text>
              <text>{{this.dynamicLine}}</text>
            </box>
            `,
            { strictMode: true },
          ),
          this,
        )
      }
    }

    const setup = await testRender(TextSemanticsComp, { width: 30, height: 8 })
    trackRenderer(setup.renderer)
    await setup.renderOnce()
    const frame = setup.captureCharFrame()
    const lines = frame.split("\n").map((l) => l.trimEnd())
    expect(lines[0]).toBe("Bold and Italic")
    expect(lines[1]).toBe("Line 1")
    expect(lines[2]).toBe("Line 2")
    expect(lines[3]).toBe("Dynamic A")
    expect(lines[4]).toBe("Dynamic B")
  })

  test("resets removed style keys and removed props to undefined, supports {{on}} and ref", async () => {
    const setup = await createTestRenderer({ width: 30, height: 6 })
    trackRenderer(setup.renderer)
    const doc = new OpenTUIDocument(setup.renderer)
    const rootEl = doc.wrapRootRenderable(setup.renderer.root)
    const boxEl = doc.createElement("box")
    rootEl.appendChild(boxEl)
    const box = boxEl.renderable as BoxRenderable

    let refNode: unknown = null
    boxEl.applyProps({
      ref: (el: unknown) => {
        refNode = el
      },
      title: "Initial",
      border: true,
      style: {
        width: 20,
        height: 4,
        backgroundColor: "#ff0000",
      },
    })

    expect(refNode).toBe(box)
    expect(box.title).toBe("Initial")
    expect(box.border).toBe(true)
    expect(box.width).toBe(20)
    expect(box.backgroundColor.r).toBeCloseTo(1, 2)

    // Remove `title` and `style.backgroundColor`
    boxEl.applyProps({
      ref: (el: unknown) => {
        refNode = el
      },
      border: false,
      style: {
        width: 12,
      },
    })

    expect(box.title).toBeUndefined()
    expect(box.border).toBe(false)
    expect(box.width).toBe(12)
    expect(box.backgroundColor.a).toBe(0)

    // Verify {{on}} works on OpenTUIElement (including classList / tagName / id)
    let emittedPayload: unknown = null
    class OnModifierComp extends Component {
      handleCustom = (payload: unknown) => {
        emittedPayload = payload
      }
      static {
        setComponentTemplate(
          precompileTemplate(`<input id="my-input" {{on "custom-evt" this.handleCustom}} />`, {
            strictMode: true,
            scope: () => ({ on }),
          }),
          this,
        )
      }
    }

    const setupOn = await testRender(OnModifierComp, { width: 20, height: 3 })
    trackRenderer(setupOn.renderer)
    const input = setupOn.renderer.root.getRenderable("my-input") as InputRenderable
    input.emit("custom-evt", "hello-event")
    expect(emittedPayload).toBe("hello-event")

    // Verify applyProps handles focused and ignores removed on* / on:* event props
    const inputEl = doc.createElement("input")
    rootEl.appendChild(inputEl)
    const inputRenderable = inputEl.renderable as InputRenderable
    let blockedCalls = 0
    inputEl.applyProps({
      focused: true,
      onInput: () => {
        blockedCalls += 1
      },
      onSubmit: () => {
        blockedCalls += 1
      },
      "on:ping": () => {
        blockedCalls += 1
      },
    })
    expect(inputRenderable.focused).toBe(true)
    inputRenderable.value = "abc"
    inputRenderable.emit("input", "abc")
    inputRenderable.emit("enter", "abc")
    inputRenderable.emit("ping", "pong")
    expect(blockedCalls).toBe(0)

    // Verify addEventListener / removeEventListener handles aliases, bridged properties, ordering, once, and cleanup
    let inputVal = ""
    let submitVal = ""
    const onInput = (val: unknown) => {
      inputVal = String(val)
    }
    const onSubmit = (val: unknown) => {
      submitVal = String(val)
    }
    inputEl.addEventListener("input", onInput)
    inputEl.addEventListener("submit", onSubmit)
    inputRenderable.emit("input", "abc")
    inputRenderable.emit("enter", "abc")
    expect(inputVal).toBe("abc")
    expect(submitVal).toBe("abc")
    inputEl.removeEventListener("input", onInput)
    inputEl.removeEventListener("submit", onSubmit)

    const textareaEl = doc.createElement("textarea")
    rootEl.appendChild(textareaEl)
    const textareaRenderable = textareaEl.renderable as TextareaRenderable
    const bridgedOrder: string[] = []
    const firstSubmit = () => bridgedOrder.push("first")
    const onceSubmit = () => bridgedOrder.push("once")
    const secondSubmit = () => bridgedOrder.push("second")
    textareaEl.addEventListener("submit", firstSubmit)
    textareaEl.addEventListener("submit", onceSubmit, { once: true })
    textareaEl.addEventListener("submit", secondSubmit)
    expect(textareaRenderable.onSubmit).toBeTypeOf("function")
    textareaRenderable.onSubmit?.({} as never)
    textareaRenderable.onSubmit?.({} as never)
    expect(bridgedOrder).toEqual(["first", "once", "second", "first", "second"])
    textareaEl.removeEventListener("submit", firstSubmit)
    expect(textareaRenderable.onSubmit).toBeTypeOf("function")
    textareaEl.removeEventListener("submit", secondSubmit)
    expect(textareaRenderable.onSubmit).toBeUndefined()

    inputEl.applyProps({ focused: false })
    expect(inputRenderable.focused).toBe(false)

    // Separate _argsCache from _propCache: applyProps must not clobber ...attributes / setAttribute
    const cardEl = doc.createElement("box")
    rootEl.appendChild(cardEl)
    cardEl.setAttribute("id", "card")
    cardEl.setAttribute("border", "true")
    cardEl.applyProps({ title: "Card Title" })
    const card = cardEl.renderable as BoxRenderable
    expect(card.id).toBe("card")
    expect(card.border).toBe(true)
    expect(card.title).toBe("Card Title")
    cardEl.applyProps({ title: "Updated" })
    expect(card.id).toBe("card")
    expect(card.border).toBe(true)
    expect(card.title).toBe("Updated")

    // TextNodeRenderable.attributes resets to 0 when removed
    const spanEl = doc.createElement("span")
    const spanNode = spanEl.renderable as TextNodeRenderable
    spanEl.applyProps({ attributes: 1 })
    expect(spanNode.attributes).toBe(1)
    spanEl.applyProps({})
    expect(spanNode.attributes).toBe(0)
  })

  test("isolates multiple concurrent roots with independent renderContexts and ManualClocks", async () => {
    const clock1 = new ManualClock()
    const clock2 = new ManualClock()

    let ctx1: unknown
    let ctx2: unknown

    class RootA extends Component {
      constructor(owner: Owner, args: Record<string, never>) {
        super(owner, args)
        ctx1 = getRenderContext(this)
      }
      static {
        setComponentTemplate(precompileTemplate(`<text>Root A</text>`, { strictMode: true }), this)
      }
    }

    class RootB extends Component {
      constructor(owner: Owner, args: Record<string, never>) {
        super(owner, args)
        ctx2 = getRenderContext(this)
      }
      static {
        setComponentTemplate(precompileTemplate(`<text>Root B</text>`, { strictMode: true }), this)
      }
    }

    const first = await testRender(RootA, { width: 15, height: 3, clock: clock1 })
    const second = await testRender(RootB, { width: 15, height: 3, clock: clock2 })
    trackRenderer(first.renderer)
    trackRenderer(second.renderer)

    expect(ctx1).toBe(first.renderer)
    expect(ctx2).toBe(second.renderer)
    expect(ctx1).not.toBe(ctx2)

    first.renderer.pause()
    second.renderer.pause()
    const val1 = { x: 0 }
    const val2 = { x: 0 }
    createTimeline({ duration: 50 }, first.renderer).add(val1, { x: 100, duration: 50 })
    createTimeline({ duration: 50 }, second.renderer).add(val2, { x: 100, duration: 50 })

    clock1.advance(25)
    await first.renderOnce()
    expect(val1.x).toBe(50)
    expect(val2.x).toBe(0)

    await first.renderOnce()
    await second.renderOnce()
    expect(first.captureCharFrame()).toContain("Root A")
    expect(second.captureCharFrame()).toContain("Root B")

    // Cross-scene rebindDocument for fresh unmounted nodes vs throwing for already-mounted nodes
    const docA = new OpenTUIDocument(first.renderer)
    const docB = new OpenTUIDocument(second.renderer)
    const targetB = docB.wrapRootRenderable(second.renderer.root)
    const freshBoxFromA = docA.createElement("box")
    freshBoxFromA.setAttribute("id", "rebound-box")
    const freshTextFromA = docA.createElement("text")
    const freshTextNodeFromA = docA.createTextNode("Portal-like")
    targetB.appendChild(freshBoxFromA)
    freshBoxFromA.appendChild(freshTextFromA)
    freshTextFromA.appendChild(freshTextNodeFromA)
    expect(freshBoxFromA.ownerDocument).toBe(docB)
    expect(freshTextFromA.ownerDocument).toBe(docB)
    expect(freshTextNodeFromA.ownerDocument).toBe(docB)
    expect((freshBoxFromA.renderable as BoxRenderable).ctx).toBe(second.renderer)
    expect((freshBoxFromA.renderable as BoxRenderable).id).toBe("rebound-box")

    const targetA = docA.wrapRootRenderable(first.renderer.root)
    expect(() => targetA.appendChild(freshBoxFromA)).toThrow("Cannot move renderables between native scenes")
  })

  test("synchronously tears down Ember root on renderer.destroy(), guards re-entrant destroy, and handles ImageRenderable cleanup", async () => {
    let cleanupCount = 0
    let intervalTicks = 0
    let ticksAfterDestroy = 0
    let destroyedFlag = false

    class DestroyState {
      @tracked lines: string[] = []
    }
    const state = new DestroyState()

    class IntervalApp extends Component {
      state = state
      interval: ReturnType<typeof setInterval> | undefined

      constructor(owner: Owner, args: Record<string, never>) {
        super(owner, args)
        this.interval = setInterval(() => {
          intervalTicks++
          if (destroyedFlag) ticksAfterDestroy++
          state.lines = [...state.lines, `Line ${state.lines.length + 1}`]
        }, 5)

        registerDestructor(this, () => {
          cleanupCount++
          if (this.interval) {
            clearInterval(this.interval)
            this.interval = undefined
          }
        })
      }

      static {
        setComponentTemplate(
          precompileTemplate(
            `
            <box flexDirection="column" border>
              <text>Destroy Test</text>
              {{#each this.state.lines as |line|}}
                <text>{{line}}</text>
              {{/each}}
            </box>
            `,
            { strictMode: true },
          ),
          this,
        )
      }
    }

    const setup = await createTestRenderer({ width: 30, height: 10 })
    trackRenderer(setup.renderer)
    await render(IntervalApp, setup.renderer)
    await setup.renderOnce()
    await Bun.sleep(25)

    destroyedFlag = true
    setup.renderer.destroy()
    // Cleanup must run synchronously before renderer.destroy() returns
    expect(cleanupCount).toBe(1)
    expect(setup.renderer.isDestroyed).toBe(true)

    // Mounting onto an already destroyed renderer is a safe no-op
    await render(IntervalApp, setup.renderer)
    expect(cleanupCount).toBe(1)

    await Bun.sleep(30)
    const ticksSoon = intervalTicks
    await Bun.sleep(40)
    expect(intervalTicks).toBe(ticksSoon)
    expect(ticksAfterDestroy).toBeLessThanOrEqual(1)

    // Re-entrant destroy during initial mount
    const setupReentrant = await createTestRenderer({ width: 20, height: 5 })
    trackRenderer(setupReentrant.renderer)
    let reentrantCleanup = 0
    class ReentrantDestroyApp extends Component {
      constructor(owner: Owner, args: Record<string, never>) {
        super(owner, args)
        registerDestructor(this, () => {
          reentrantCleanup++
        })
        setupReentrant.renderer.destroy()
      }
      static {
        setComponentTemplate(precompileTemplate(`<text>Re-entrant</text>`, { strictMode: true }), this)
      }
    }
    await render(ReentrantDestroyApp, setupReentrant.renderer)
    expect(setupReentrant.renderer.isDestroyed).toBe(true)
    expect(reentrantCleanup).toBe(1)

    // ImageRenderable clears source on deferred destroy
    const setupImg = await createTestRenderer({ width: 20, height: 5 })
    trackRenderer(setupImg.renderer)
    const doc = new OpenTUIDocument(setupImg.renderer)
    const rootEl = doc.wrapRootRenderable(setupImg.renderer.root)
    const imgEl = doc.createElement("image")
    const imgRenderable = imgEl.renderable as ImageRenderable
    imgEl.setProp("source", undefined)
    rootEl.appendChild(imgEl)
    rootEl.removeChild(imgEl)
    await Promise.resolve()
    expect(imgRenderable.isDestroyed).toBe(true)
  })
})
