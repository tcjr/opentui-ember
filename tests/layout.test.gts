import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import templateOnly from "@ember/component/template-only"
import { hash } from "@ember/helper"
import { precompileTemplate } from "@ember/template-compilation"
import { tracked } from "@glimmer/tracking"
import {
  ASCIIFontRenderable,
  BoxRenderable,
  EditBufferRenderable,
  RGBA,
  ScrollBoxRenderable,
  SyntaxStyle,
  TextRenderable,
} from "@opentui/core"
import { MockTreeSitterClient } from "@opentui/core/testing"
import {
  A,
  AsciiFont,
  B,
  Box,
  Br,
  Code,
  Diff,
  Em,
  I,
  Input,
  Markdown,
  ScrollBox,
  Select,
  Span,
  Strong,
  Text,
  Textarea,
  TimeToFirstDraw,
  U,
  createRenderableComponent,
  testRender,
  useRenderer,
} from "../index.js"

let testSetup: Awaited<ReturnType<typeof testRender>> | undefined

describe("Ember Renderer | Layout & Text Parity Tests", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = undefined
    }
  })

  describe("Text, Modifiers, Whitespace, and Links", () => {
    it("renders simple text, multiline <Br />, dynamic newlines, and all 8 text modifiers", async () => {
      class App extends Component {
        dynamicText = "Dyn 1\nDyn 2"

        <template>
          <Box @flexDirection="column" @width={{50}} @height={{10}}>
            <Text>Hello World</Text>
            <Text>
              Line 1
              <Br />
              Line 2
            </Text>
            <Text>
              <B>Bold</B> <Strong>Strong</Strong> <I>Italic</I> <Em>Em</Em> <U>Under</U> <Span @fg="red">Red</Span>
            </Text>
            <Text>{{this.dynamicText}}</Text>
            <Text @whiteSpace="pre">{{this.dynamicText}}</Text>
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 55, height: 12 })
      await testSetup.renderOnce()
      const lines = testSetup
        .captureCharFrame()
        .split("\n")
        .map((l) => l.trimEnd())

      expect(lines[0]).toBe("Hello World")
      expect(lines[1]).toBe("Line 1")
      expect(lines[2]).toBe("Line 2")
      expect(lines[3]).toBe("Bold Strong Italic Em Under Red")
      expect(lines[4]).toBe("Dyn 1 Dyn 2")
      expect(lines[5]).toBe("Dyn 1")
      expect(lines[6]).toBe("Dyn 2")
    })

    it("preserves inline spaces and inherits <A @href> links through nested modifiers", async () => {
      class App extends Component {
        <template>
          <Text @id="link-text">
            Plain <A @href="https://opentui.com"><B>our</B> <I>awesome</I> <U>site</U></A> and <A @href="https://child.com">child</A>
          </Text>
        </template>
      }

      testSetup = await testRender(App, { width: 70, height: 4 })
      await testSetup.renderOnce()
      expect(testSetup.captureCharFrame()).toContain("Plain our awesome site and child")

      const textRenderable = testSetup.renderer.root.getRenderable("link-text") as TextRenderable
      const chunks = textRenderable.textNode.gatherWithInheritedStyle()
      const plainChunk = chunks.find((c) => c.text.includes("Plain"))
      const ourChunk = chunks.find((c) => c.text.includes("our"))
      const siteChunk = chunks.find((c) => c.text.includes("site"))
      const childChunk = chunks.find((c) => c.text.includes("child"))

      expect(plainChunk?.link).toBeUndefined()
      expect(ourChunk?.link?.url).toBe("https://opentui.com")
      expect(siteChunk?.link?.url).toBe("https://opentui.com")
      expect(childChunk?.link?.url).toBe("https://child.com")
    })

    it("throws on orphan non-whitespace text or text modifiers outside <Text>", async () => {
      class OrphanText extends Component {
        <template>
          <Box>Not inside text</Box>
        </template>
      }

      await expect(testRender(OrphanText, { width: 30, height: 5 })).rejects.toThrow(
        /Text must be created inside of a <Text> component/,
      )

      class OrphanSpan extends Component {
        <template>
          <Box><Span>Not inside text</Span></Box>
        </template>
      }

      await expect(testRender(OrphanSpan, { width: 30, height: 5 })).rejects.toThrow(
        /Text must be created inside of a <Text> component/,
      )
    })
  })

  describe("Code, Diff, Markdown, AsciiFont, Editors, and TimeToFirstDraw", () => {
    it.each(["code", "diff", "markdown"] as const)("%s highlights with treeSitterClient", async (tag) => {
      const client = new MockTreeSitterClient()

      class App extends Component {
        syntaxStyle = SyntaxStyle.create(useRenderer(this).nativeScene)
        client = client
        isDiff = tag === "diff"
        isMarkdown = tag === "markdown"
        diffContent = "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b"
        mdContent = "```js\na\n```"

        <template>
          {{#if this.isDiff}}
            <Diff
              @syntaxStyle={{this.syntaxStyle}}
              @treeSitterClient={{this.client}}
              @diff={{this.diffContent}}
              @filetype="js"
            />
          {{else if this.isMarkdown}}
            <Markdown @syntaxStyle={{this.syntaxStyle}} @treeSitterClient={{this.client}} @content={{this.mdContent}} />
          {{else}}
            <Code @content="a" @filetype="js" @syntaxStyle={{this.syntaxStyle}} @treeSitterClient={{this.client}} />
          {{/if}}
        </template>
      }

      testSetup = await testRender(App, { width: 30, height: 8 })
      await testSetup.renderOnce()
      const highlighting = client.isHighlighting()
      await client.destroy()
      expect(highlighting).toBe(true)
    })

    it.each(["textarea", "input"] as const)("%s scrolls with scrollMargin", async (tag) => {
      class App extends Component {
        isInput = tag === "input"

        <template>
          {{#if this.isInput}}
            <Input @width={{10}} @scrollMargin={{0.75}} />
          {{else}}
            <Textarea @height={{10}} @scrollMargin={{0.75}} />
          {{/if}}
        </template>
      }

      testSetup = await testRender(App, { width: 20, height: 12 })
      const editor = testSetup.renderer.root.getChildren()[0] as EditBufferRenderable
      const isInput = tag === "input"
      editor.setText((isInput ? "a" : "a\n").repeat(32))
      await testSetup.renderOnce()
      editor.cursorOffset = isInput ? 8 : 16
      expect(editor.editorView.getViewport()[isInput ? "offsetX" : "offsetY"]).toBe(3)
    })

    it.each(["bg", "fg"] as const)("AsciiFont paints selection %s", async (channel) => {
      class App extends Component {
        <template>
          <AsciiFont @text="HI" @selectionBg="red" @selectionFg="blue" />
        </template>
      }

      testSetup = await testRender(App, { width: 30, height: 10 })
      const font = testSetup.renderer.root.getChildren()[0] as ASCIIFontRenderable
      await testSetup.renderOnce()
      testSetup.renderer.startSelection(font, font.x, font.y)
      testSetup.renderer.updateSelection(font, font.x + 4, font.y)
      const color = RGBA.fromHex(channel === "bg" ? "#ff0000" : "#0000ff")
      expect(font.frameBuffer.getSpanLines()[0]!.spans[0]![channel]).toEqual(color)
    })

    it("renders TimeToFirstDraw component", async () => {
      class App extends Component {
        <template>
          <Box @width={{30}} @height={{3}}>
            <TimeToFirstDraw @label="TTFD:" />
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 35, height: 5 })
      await testSetup.renderOnce()
      const frame = testSetup.captureCharFrame()
      expect(frame).toContain("TTFD:")
    })
  })

  describe("Issue #391 Prop-Removal Resets, Select Indicator Reset, Duplicate IDs, and ScrollBox Clipping", () => {
    it("restores Select selection indicator when prop resets to undefined", async () => {
      class IndicatorState {
        @tracked showSelectionIndicator: boolean | undefined = false
      }
      const state = new IndicatorState()
      const options = [{ name: "Option", description: "" }]

      class App extends Component {
        state = state
        options = options

        <template>
          <Select
            @width={{20}}
            @height={{2}}
            @showDescription={{false}}
            @showSelectionIndicator={{this.state.showSelectionIndicator}}
            @options={{this.options}}
          />
        </template>
      }

      testSetup = await testRender(App, { width: 20, height: 2 })
      await testSetup.renderOnce()
      expect(testSetup.captureCharFrame().split("\n")[0]!.startsWith(" Option")).toBe(true)

      state.showSelectionIndicator = undefined
      await testSetup.settled()
      await testSetup.renderOnce()
      expect(testSetup.captureCharFrame().split("\n")[0]!.startsWith(" ▶ Option")).toBe(true)
    })

    it("resets alignItems when removed from @style hash or switched via {{#if}}", async () => {
      class StyleState {
        @tracked styleObj: Record<string, unknown> = { alignItems: "center" }
        @tracked switched = false
      }
      const state = new StyleState()

      class App extends Component {
        state = state

        <template>
          <Box @flexDirection="column">
            <Box @style={{this.state.styleObj}} @width={{40}} @height={{2}}>
              <Text>StyleTest</Text>
            </Box>
            {{#if this.state.switched}}
              <Box @width={{40}} @height={{2}}>
                <Text>DefaultBranch</Text>
              </Box>
            {{else}}
              <Box @alignItems="center" @width={{40}} @height={{2}}>
                <Text>CenteredBranch</Text>
              </Box>
            {{/if}}
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 40, height: 6 })
      await testSetup.renderOnce()
      let lines = testSetup.captureCharFrame().split("\n")
      const styleLineBefore = lines.find((l) => l.includes("StyleTest"))!
      const branchLineBefore = lines.find((l) => l.includes("CenteredBranch"))!
      expect(styleLineBefore.trimStart()).not.toBe(styleLineBefore)
      expect(branchLineBefore.trimStart()).not.toBe(branchLineBefore)

      state.styleObj = {}
      state.switched = true
      await testSetup.settled()
      await testSetup.renderOnce()
      lines = testSetup.captureCharFrame().split("\n")
      const styleLineAfter = lines.find((l) => l.includes("StyleTest"))!
      const branchLineAfter = lines.find((l) => l.includes("DefaultBranch"))!
      expect(styleLineAfter.indexOf("StyleTest")).toBe(0)
      expect(branchLineAfter.indexOf("DefaultBranch")).toBe(0)
    })

    it("removes the exact duplicate-id child during keyed {{#each}} reconciliation", async () => {
      class DupState {
        @tracked items = [0, 1, 2]
      }
      const state = new DupState()

      class App extends Component {
        state = state

        <template>
          <Box @id="container">
            {{#each this.state.items key="@identity" as |item|}}
              <Box @id="duplicate" @height={{1}} @flexShrink={{0}}>
                <Text>{{item}}</Text>
              </Box>
            {{/each}}
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 20, height: 5 })
      await testSetup.renderOnce()

      const container = testSetup.renderer.root.getRenderable("container") as BoxRenderable
      const initialChildren = container.getChildren()
      const removedChild = initialChildren[1]!

      state.items = [0, 2]
      await testSetup.settled()
      await testSetup.renderOnce()

      const children = container.getChildren()
      expect(children).toHaveLength(2)
      expect(children[0]).toBe(initialChildren[0])
      expect(children[1]).toBe(initialChildren[2])
      expect(removedChild.parent).toBeNull()
    })

    it("clips nested scrollbox content (issue #388)", async () => {
      const innerLines = Array.from({ length: 12 }, (_, i) => `LEAK-${i}`)

      class App extends Component {
        innerLines = innerLines

        <template>
          <Box @style={{hash width=50 height=18 flexDirection="column" border=true gap=0}}>
            <Text>HEADER</Text>
            <ScrollBox
              @id="outer-scroll"
              @style={{hash width=48 height=12 border=true overflow="hidden" paddingTop=0 paddingBottom=0 paddingLeft=0 paddingRight=0}}
              @scrollY={{true}}
            >
              <ScrollBox
                @id="inner-scroll"
                @style={{hash width=44 height=6 border=true overflow="hidden" paddingTop=0 paddingBottom=0 paddingLeft=0 paddingRight=0}}
                @scrollY={{true}}
              >
                {{#each this.innerLines key="@identity" as |line|}}
                  <Text>{{line}}</Text>
                {{/each}}
              </ScrollBox>
            </ScrollBox>
            <Text>FOOTER</Text>
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 52, height: 20 })
      await testSetup.renderOnce()

      const outer = testSetup.renderer.root.findDescendantById("outer-scroll") as ScrollBoxRenderable
      const inner = testSetup.renderer.root.findDescendantById("inner-scroll") as ScrollBoxRenderable
      inner.scrollTo({ x: 0, y: 100 })
      outer.scrollTo({ x: 0, y: 50 })
      await testSetup.renderOnce()

      const frame = testSetup.captureCharFrame()
      const visibleLeakLines = frame.split("\n").filter((line) => line.includes("LEAK-"))
      expect(visibleLeakLines.length).toBeLessThanOrEqual(4)
      expect(frame).toContain("HEADER")
      expect(frame).toContain("FOOTER")
    })

    it("supports createRenderableComponent() for custom renderables", async () => {
      class CustomPanelRenderable extends BoxRenderable {}
      const CustomPanel = createRenderableComponent(CustomPanelRenderable)

      const App = setComponentTemplate(
        precompileTemplate(
          `<CustomPanel @border={{true}} @width={{20}} @height={{4}}><Text>Extended Panel</Text></CustomPanel>`,
          { strictMode: true, scope: () => ({ CustomPanel, Text }) },
        ),
        templateOnly(),
      )

      testSetup = await testRender(App, { width: 24, height: 6 })
      await testSetup.renderOnce()
      const rootChild = testSetup.renderer.root.getChildren()[0]
      expect(rootChild).toBeInstanceOf(CustomPanelRenderable)
      expect(testSetup.captureCharFrame()).toContain("Extended Panel")
    })
  })
})
