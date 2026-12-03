import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { hash } from "@ember/helper"
import { run } from "@ember/runloop"
import { tracked } from "@glimmer/tracking"
import { existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import {
  ASCIIFontRenderable,
  BoxRenderable,
  CodeRenderable,
  DiffRenderable,
  ImageRenderable,
  InputRenderable,
  LineNumberRenderable,
  MarkdownRenderable,
  ScrollBoxRenderable,
  SelectRenderable,
  SyntaxStyle,
  TabSelectRenderable,
  TextareaRenderable,
  VideoRenderable,
  type KeyEvent,
  type PasteEvent,
} from "@opentui/core"
import { ManualClock, MockTreeSitterClient } from "@opentui/core/testing"
import {
  AsciiFont,
  Box,
  Code,
  Diff,
  Image,
  Input,
  LineNumber,
  Markdown,
  ScrollBox,
  Select,
  TabSelect,
  Text,
  Textarea,
  Video,
  on,
  ref,
  testRender,
  useRenderer,
} from "../index.js"

const PNG_1X1 = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWP4z8DwHwAFAAH/e+m+7wAAAABJRU5ErkJggg==",
    "base64",
  ),
)

const testDir = dirname(fileURLToPath(import.meta.url))
const VIDEO_FIXTURE = (() => {
  const fromTestDir = resolve(testDir, "fixtures/testsrc-160x90-24fps-2s-video-only.mp4")
  if (existsSync(fromTestDir)) return fromTestDir
  const fromNodeTestDir = resolve(testDir, "../../tests/fixtures/testsrc-160x90-24fps-2s-video-only.mp4")
  if (existsSync(fromNodeTestDir)) return fromNodeTestDir
  return resolve(process.cwd(), "tests/fixtures/testsrc-160x90-24fps-2s-video-only.mp4")
})()

let setup: Awaited<ReturnType<typeof testRender>> | undefined

describe("Ember Renderer - Native Editors & Media Renderables", () => {
  afterEach(async () => {
    if (setup) {
      if (!setup.renderer.isDestroyed) {
        setup.renderer.destroy()
      }
      await setup.renderer.closed
      setup = undefined
    }
  })

  it("preserves editor state through keyed moves and defers disposal of removed editors", async () => {
    class EditorState {
      @tracked value = "seed"
      @tracked items = ["textarea", "input"]
      @tracked styled = true
    }
    const state = new EditorState()

    let box!: BoxRenderable
    let textarea!: TextareaRenderable
    let input!: InputRenderable

    class App extends Component {
      state = state
      setBox = (el: BoxRenderable) => {
        box = el
      }
      setTextarea = (el: TextareaRenderable) => {
        textarea = el
      }
      setInput = (el: InputRenderable) => {
        input = el
      }
      isTextarea = (item: string) => item === "textarea"
      get currentStyle(): Record<string, unknown> {
        return this.state.styled ? { selectionOccupancy: "boundary" } : {}
      }

      <template>
        <Box {{ref this.setBox}}>
          {{#each this.state.items key="@identity" as |item|}}
            {{#if (this.isTextarea item)}}
              <Textarea
                {{ref this.setTextarea}}
                @initialValue={{this.state.value}}
                @height={{1}}
                @style={{this.currentStyle}}
              />
            {{else}}
              <Input {{ref this.setInput}} @value={{this.state.value}} @style={{this.currentStyle}} />
            {{/if}}
          {{/each}}
        </Box>
      </template>
    }

    setup = await testRender(App, { width: 16, height: 3, clock: new ManualClock() })
    const original = [input, textarea]
    expect(textarea.selectionOccupancy).toBe("boundary")

    textarea.gotoBufferEnd()
    textarea.insertText("!")
    state.value = "next"
    state.items = ["input", "textarea"]
    state.styled = false
    await setup.settled()
    await setup.renderOnce()

    expect(box.getChildren()).toEqual(original)
    expect(textarea.plainText).toBe("seed!")
    expect(input.value).toBe("next")
    expect(textarea.selectionOccupancy).toBe("cell")
    expect(setup.captureCharFrame()).toContain("seed!")

    textarea.undo()
    expect(textarea.plainText).toBe("seed")

    run(() => {
      state.items = ["input"]
    })
    expect(textarea.parent).toBeNull()
    expect(textarea.isDestroyed).toBe(false)
    await Promise.resolve()
    expect(textarea.isDestroyed).toBe(true)
    expect(input.isDestroyed).toBe(false)

    setup.renderer.destroy()
    await setup.renderer.closed
    expect(input.isDestroyed).toBe(true)
  })

  it("replaces controlled Input handlers without duplicates and respects preventDefault", async () => {
    class ControlledState {
      @tracked value = ""
      @tracked version = 0
    }
    const state = new ControlledState()
    const events: string[] = []
    let input!: InputRenderable

    class App extends Component {
      state = state
      setInput = (el: InputRenderable) => {
        input = el
      }
      onKeyDown = (event: KeyEvent) => {
        if (event.name === "x") event.preventDefault()
      }
      onPaste = (event: PasteEvent) => {
        event.preventDefault()
      }
      get onInput() {
        const current = this.state.version
        return (next: string) => {
          events.push(`${current}:input:${next}`)
          this.state.value = next
        }
      }
      get onChange() {
        const current = this.state.version
        return (next: string) => events.push(`${current}:change:${next}`)
      }
      get onSubmit() {
        const current = this.state.version
        return (next: string) => events.push(`${current}:submit:${next}`)
      }

      <template>
        <Input
          {{ref this.setInput}}
          @focused={{true}}
          @value={{this.state.value}}
          {{on "keydown" this.onKeyDown}}
          {{on "paste" this.onPaste}}
          {{on "input" this.onInput}}
          {{on "change" this.onChange}}
          {{on "submit" this.onSubmit}}
        />
      </template>
    }

    setup = await testRender(App, { width: 16, height: 2, clock: new ManualClock() })
    const original = input
    await setup.mockInput.typeText("xa")
    await setup.mockInput.pasteBracketedText("blocked")

    state.version = 1
    await setup.settled()
    await setup.mockInput.typeText("b")
    setup.mockInput.pressEnter()
    await setup.settled()

    expect(events).toEqual(["0:input:a", "1:input:ab", "1:change:ab", "1:submit:ab"])
    expect(input).toBe(original)
    expect(state.value).toBe("ab")

    input.blur()
    expect(events).toHaveLength(4)
  })

  it("renders LineNumber, Diff, Code, Markdown, AsciiFont, TabSelect, Select, and ScrollBox", async () => {
    const mockClient = new MockTreeSitterClient()
    mockClient.setMockResult({ highlights: [] })

    let lineNumberRef!: LineNumberRenderable
    let diffRef!: DiffRenderable
    let codeRef!: CodeRenderable
    let mdRef!: MarkdownRenderable
    let fontRef!: ASCIIFontRenderable
    let tabRef!: TabSelectRenderable
    let selectRef!: SelectRenderable
    let scrollRef!: ScrollBoxRenderable

    class App extends Component {
      syntaxStyle = SyntaxStyle.fromStyles(
        {
          keyword: { fg: "#C792EA" },
          default: { fg: "#FFFFFF" },
        },
        useRenderer(this).nativeScene,
      )
      client = mockClient
      tabOptions = [
        { name: "Files", description: "File list", value: "files" },
        { name: "Diff", description: "Diff view", value: "diff" },
      ]
      selectOptions = [{ name: "First", description: "One", value: 1 }]

      setLineNumber = (el: LineNumberRenderable) => (lineNumberRef = el)
      setDiff = (el: DiffRenderable) => (diffRef = el)
      setCode = (el: CodeRenderable) => (codeRef = el)
      setMd = (el: MarkdownRenderable) => (mdRef = el)
      setFont = (el: ASCIIFontRenderable) => (fontRef = el)
      setTab = (el: TabSelectRenderable) => (tabRef = el)
      setSelect = (el: SelectRenderable) => (selectRef = el)
      setScroll = (el: ScrollBoxRenderable) => (scrollRef = el)

      <template>
        <ScrollBox {{ref this.setScroll}} @width="100%" @height="100%">
          <TabSelect {{ref this.setTab}} @options={{this.tabOptions}} @height={{2}} />
          <Select {{ref this.setSelect}} @options={{this.selectOptions}} @height={{2}} />
          <AsciiFont {{ref this.setFont}} @text="OK" />
          <LineNumber {{ref this.setLineNumber}} @fg="#888888" @minWidth={{3}} @paddingRight={{1}} @height={{4}}>
            <Code {{ref this.setCode}} @content="const x = 1\nconst y = 2" @filetype="ts" @syntaxStyle={{this.syntaxStyle}} @treeSitterClient={{this.client}} />
          </LineNumber>
          <Diff
            {{ref this.setDiff}}
            @diff={{"--- a/f\n+++ b/f\n@@ -1 +1 @@\n-old\n+new"}}
            @filetype="ts"
            @syntaxStyle={{this.syntaxStyle}}
            @treeSitterClient={{this.client}}
            @height={{4}}
          />
          <Markdown {{ref this.setMd}} @content="# Heading" @syntaxStyle={{this.syntaxStyle}} @treeSitterClient={{this.client}} />
        </ScrollBox>
      </template>
    }

    setup = await testRender(App, { width: 50, height: 24 })
    await setup.renderOnce()
    await mockClient.destroy()

    expect(scrollRef).toBeInstanceOf(ScrollBoxRenderable)
    expect(tabRef).toBeInstanceOf(TabSelectRenderable)
    expect(selectRef).toBeInstanceOf(SelectRenderable)
    expect(fontRef).toBeInstanceOf(ASCIIFontRenderable)
    expect(lineNumberRef).toBeInstanceOf(LineNumberRenderable)
    expect(codeRef).toBeInstanceOf(CodeRenderable)
    expect(diffRef).toBeInstanceOf(DiffRenderable)
    expect(mdRef).toBeInstanceOf(MarkdownRenderable)
    expect(setup.captureCharFrame()).toContain("Heading")
  })

  it("loads ImageRenderable bytes, clears on source removal, restores defaults, and cancels pending load on unmount", async () => {
    class ImgState {
      @tracked revision = 0
      @tracked hasSource = true
      @tracked configured = true
    }
    const state = new ImgState()
    let imageRef: ImageRenderable | null = null
    const loaded: string[] = []

    class App extends Component {
      state = state
      setRef = (el: ImageRenderable) => {
        imageRef = el
      }
      onLoad = (img: { info: () => { format: string } }) => {
        loaded.push(img.info().format)
      }
      get sourceValue() {
        return this.state.hasSource ? PNG_1X1 : undefined
      }
      get styleObj() {
        return { width: 4, height: 2, left: this.state.revision }
      }
      get fitValue() {
        return this.state.configured ? ("fill" as const) : undefined
      }
      get protocolValue() {
        return this.state.configured ? ("blocks" as const) : undefined
      }
      get cropValue() {
        return this.state.configured ? { left: 0, top: 0, width: 1, height: 1 } : undefined
      }

      <template>
        <Image
          {{ref this.setRef}}
          @source={{this.sourceValue}}
          @fit={{this.fitValue}}
          @protocol={{this.protocolValue}}
          @crop={{this.cropValue}}
          @style={{this.styleObj}}
          {{on "load" this.onLoad}}
        />
      </template>
    }

    setup = await testRender(App, { width: 10, height: 6 })
    await setup.renderOnce()
    expect(imageRef).toBeInstanceOf(ImageRenderable)
    await imageRef!.loadPromise
    expect(loaded).toEqual(["png"])
    expect(imageRef!.image?.width).toBe(1)

    const loadedImg = imageRef!.image
    state.revision = 1
    await setup.settled()
    await setup.renderOnce()
    expect(imageRef!.image).toBe(loadedImg)
    expect(loaded).toEqual(["png"])

    state.hasSource = false
    state.configured = false
    await setup.settled()
    if (imageRef!.loadPromise) await imageRef!.loadPromise
    await setup.renderOnce()
    expect(imageRef!.source).toBeUndefined()
    expect(imageRef!.image).toBeNull()
    expect(imageRef!.fit).toBe("fit")
    expect(imageRef!.protocol).toBe("auto")
    expect(imageRef!.crop).toBeUndefined()

    // Also verify pending Response stream load cancels on unmount
    setup.renderer.destroy()
    await setup.renderer.closed

    let streamController!: ReadableStreamDefaultController<Uint8Array>
    let cancelled = false
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller
        },
        cancel() {
          cancelled = true
        },
      }),
    )

    class StreamState {
      @tracked visible = true
    }
    const streamState = new StreamState()
    let streamImgRef: ImageRenderable | null = null

    class StreamApp extends Component {
      state = streamState
      response = response
      setRef = (el: ImageRenderable) => {
        streamImgRef = el
      }

      <template>
        {{#if this.state.visible}}
          <Image {{ref this.setRef}} @source={{this.response}} />
        {{/if}}
      </template>
    }

    setup = await testRender(StreamApp, { width: 4, height: 2 })
    const pending = streamImgRef!.loadPromise!
    streamState.visible = false
    await setup.settled()
    await Promise.resolve()
    if (!cancelled) {
      streamController.enqueue(PNG_1X1)
      streamController.close()
    }
    await pending
    expect(cancelled).toBe(true)
    expect(streamImgRef!.image).toBeNull()
  })

  it("creates VideoRenderable, opens real media, and handles crop updates and removal", async () => {
    let videoRef: VideoRenderable | null = null
    const readies: number[] = []
    const failures: string[] = []

    class VideoState {
      @tracked crop: { left: number; top: number; width: number; height: number } | undefined = {
        left: 80,
        top: 45,
        width: 80,
        height: 45,
      }
    }
    const state = new VideoState()

    class App extends Component {
      state = state
      source = VIDEO_FIXTURE
      setRef = (el: VideoRenderable) => {
        videoRef = el
      }
      onReady = (metadata: { width: number }) => {
        readies.push(metadata.width)
      }
      onError = (error: Error) => {
        failures.push(error.message)
      }

      <template>
        <Video
          {{ref this.setRef}}
          @crop={{this.state.crop}}
          @source={{this.source}}
          @maxFps={{12}}
          @style={{hash width=8 height=4}}
          {{on "ready" this.onReady}}
          {{on "error" this.onError}}
        />
      </template>
    }

    setup = await testRender(App, { width: 12, height: 6 })
    await setup.renderOnce()

    expect(videoRef).toBeInstanceOf(VideoRenderable)
    expect(failures).toEqual([])
    expect(readies).toEqual([160])
    expect(videoRef!.videoMetadata?.fps).toBe(24)
    expect(videoRef!.maxFps).toBe(12)
    expect(videoRef!.crop).toEqual({ left: 80, top: 45, width: 80, height: 45 })

    state.crop = undefined
    await setup.settled()
    expect(videoRef!.crop).toBeUndefined()
  })
})
