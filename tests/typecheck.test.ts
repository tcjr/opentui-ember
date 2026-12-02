import { describe, expect, it } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const emberTscBin = resolve(packageDir, "node_modules/.bin/ember-tsc")

function runEmberTscOnFiles(files: Record<string, string>) {
  const scratchDir = mkdtempSync(join(tmpdir(), "opentui-ember-typecheck-"))
  try {
    symlinkSync(join(packageDir, "node_modules"), join(scratchDir, "node_modules"), "dir")

    writeFileSync(
      join(scratchDir, "tsconfig.json"),
      JSON.stringify(
        {
          compilerOptions: {
            lib: ["ESNext", "DOM"],
            target: "ESNext",
            module: "NodeNext",
            moduleResolution: "NodeNext",
            moduleDetection: "force",
            verbatimModuleSyntax: true,
            noEmit: true,
            experimentalDecorators: true,
            strict: true,
            skipLibCheck: true,
            types: ["node", "bun"],
            typeRoots: [join(packageDir, "node_modules/@types"), join(packageDir, "../../node_modules/@types")],
            paths: {
              "@opentui/ember": [join(packageDir, "index.ts")],
              "@opentui/ember/components": [join(packageDir, "components.ts")],
            },
          },
          glint: {
            environment: ["ember-template-imports"],
          },
          include: [...Object.keys(files), join(packageDir, "src/types/virtual-modules.d.ts")],
        },
        null,
        2,
      ),
    )

    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(scratchDir, name), content)
    }

    return spawnSync(emberTscBin, ["-p", join(scratchDir, "tsconfig.json"), "--noEmit"], {
      cwd: scratchDir,
      encoding: "utf8",
    })
  } finally {
    rmSync(scratchDir, { recursive: true, force: true })
  }
}

describe("Ember .gts Glint typechecking", () => {
  it("passes ember-tsc on valid positive .gts component, slot, modifier, and lowercase tag usage", () => {
    const result = runEmberTscOnFiles({
      "positive.gts": `
import Component from "@glimmer/component"
import { hash } from "@ember/helper"
import {
  SlotTree,
  type BoxRenderable,
  type ContentChangeEvent,
  type CursorChangeEvent,
  type KeyEvent,
  type MouseEvent,
  type NativeImage,
  type PasteEvent,
  type SelectOption,
  type SubmitEvent,
  type TabSelectOption,
  type VideoMetadata,
} from "@opentui/core"
import {
  A,
  B,
  Box,
  Br,
  Dynamic,
  ErrorBoundary,
  Image,
  Input,
  Portal,
  Select,
  Span,
  TabSelect,
  Text,
  Textarea,
  TimeToFirstDraw,
  Video,
  createEmberSlotRegistry,
  createSlot,
  createTreeSlot,
  on,
  onKey,
  onResize,
  ref,
  useRenderer,
  type EmberSlotNode,
  type EmberTreeSlotNode,
} from "@opentui/ember"

interface MySlots {
  status: { label: string }
}

type MyTreeSlots = {
  footer: { user: string }
  "footer.status": Record<string, never>
}

class ChildComp extends Component<{ Args: { title: string } }> {
  <template>
    <Text>{{@title}}</Text>
  </template>
}

export class PositiveExample extends Component {
  renderer = useRenderer(this)
  registry = createEmberSlotRegistry<MySlots>(this.renderer, { app: "test" })
  BoundSlot = createSlot(this.registry)
  tree = new SlotTree<EmberTreeSlotNode, MyTreeSlots>()
  TreeSlot = createTreeSlot(this.tree)

  ChildComp = ChildComp
  childArgs = { title: "Hello" }
  footerInput = { user: "ada" }
  selectOptions = [{ name: "One", description: "First", value: 1 }]
  tabOptions: TabSelectOption[] = [{ name: "Tab", description: "First tab", value: 0 }]

  captureBox = (_el: BoxRenderable) => {}
  handleKey = (_key: KeyEvent) => {}
  handlePaste = (_event: PasteEvent) => {}
  handleMouse = (_event: MouseEvent) => {}
  handleResize = (_w: number, _h: number) => {}
  handleSizeChange = () => {}
  handleBoxResized = (_size: { width: number; height: number }) => {}
  handleCustom = (_payload: { ok: boolean }) => {}
  handleInput = (_val: string) => {}
  handleTextareaSubmit = (_event: SubmitEvent) => {}
  handleContentChange = (_event: ContentChangeEvent) => {}
  handleCursorChange = (_event: CursorChangeEvent) => {}
  handleSelect = (_index: number, _option: SelectOption | null) => {}
  handleTabSelect = (_index: number, _option: TabSelectOption | null) => {}
  handleImageLoad = (_image: NativeImage) => {}
  handleImageError = (_error: unknown) => {}
  handleVideoReady = (_metadata: VideoMetadata) => {}
  handleVideoError = (_error: Error) => {}
  handleVideoSeek = (_time: number) => {}
  handleBoundaryError = (_error: Error) => {}

  <template>
    <Box
      @width={{20}}
      @height={{10}}
      @style={{hash border=true}}
      {{ref this.captureBox}}
      {{onKey this.handleKey}}
      {{onResize this.handleResize scope="element"}}
      {{on "resized" this.handleBoxResized}}
      {{on "mousedown" this.handleMouse}}
      {{on "keydown" this.handleKey}}
      {{on "paste" this.handlePaste}}
      {{on "size-change" this.handleSizeChange}}
      {{on "custom-evt" this.handleCustom}}
    >
      <Text>
        <B>Bold</B> <Span @fg="red">Red</Span> <Br /> <A @href="https://example.com">Link</A>
      </Text>
      <Input
        @focused={{true}}
        {{on "input" this.handleInput}}
        {{on "change" this.handleInput}}
        {{on "submit" this.handleInput once=true}}
        {{on "enter" this.handleInput}}
        {{on "keydown" this.handleKey}}
        {{on "paste" this.handlePaste}}
      />
      <Textarea
        {{on "submit" this.handleTextareaSubmit}}
        {{on "content-change" this.handleContentChange}}
        {{on "cursor-change" this.handleCursorChange}}
        {{on "keydown" this.handleKey}}
        {{on "paste" this.handlePaste}}
      />
      <Select
        @options={{this.selectOptions}}
        {{on "change" this.handleSelect}}
        {{on "select" this.handleSelect}}
        {{on "selectionChanged" this.handleSelect}}
        {{on "itemSelected" this.handleSelect}}
      />
      <TabSelect
        @options={{this.tabOptions}}
        {{on "change" this.handleTabSelect}}
        {{on "select" this.handleTabSelect}}
        {{on "selectionChanged" this.handleTabSelect}}
        {{on "itemSelected" this.handleTabSelect}}
      />
      <Image {{on "load" this.handleImageLoad}} {{on "error" this.handleImageError}} />
      <Video
        {{on "ready" this.handleVideoReady}}
        {{on "error" this.handleVideoError}}
        {{on "seek" this.handleVideoSeek}}
      />
      <TimeToFirstDraw @label="TTFD" />
      <Dynamic @component={{this.ChildComp}} @props={{this.childArgs}} {{on "input" this.handleInput}} />
      <Portal>
        <Text>In portal</Text>
      </Portal>
      <ErrorBoundary @component={{this.ChildComp}} @args={{this.childArgs}} @onError={{this.handleBoundaryError}}>
        <:fallback as |err reset|>
          <Text>{{err.message}}</Text>
        </:fallback>
      </ErrorBoundary>
      <this.BoundSlot @name="status" @label="ok" />
      <this.TreeSlot @path="footer" @input={{this.footerInput}} />
      <box border><text>Lowercase</text></box>
      <input {{on "input" this.handleInput}} />
    </Box>
  </template>
}
`,
    })

    if (result.status !== 0) {
      throw new Error(`ember-tsc failed (${result.status}):\n${result.stdout}\n${result.stderr}`)
    }
    expect(result.status).toBe(0)
  })

  it("enforces @glint-expect-error directives on invalid component args, slot names, and required inputs", () => {
    const expectErrorResult = runEmberTscOnFiles({
      "negative-expected.gts": `
import Component from "@glimmer/component"
import {
  SlotTree,
  type MouseEvent,
  type NativeImage,
  type PasteEvent,
  type SelectOption,
  type SubmitEvent,
  type VideoMetadata,
} from "@opentui/core"
import {
  A,
  Box,
  Image,
  Input,
  Select,
  TabSelect,
  Textarea,
  Video,
  createEmberSlotRegistry,
  createSlot,
  createTreeSlot,
  on,
  useRenderer,
  type EmberTreeSlotNode,
} from "@opentui/ember"

interface MySlots {
  status: { label: string }
}

type MyTreeSlots = {
  footer: { user: string }
}

export class NegativeExpected extends Component {
  renderer = useRenderer(this)
  registry = createEmberSlotRegistry<MySlots>(this.renderer, {})
  BoundSlot = createSlot(this.registry)
  tree = new SlotTree<EmberTreeSlotNode, MyTreeSlots>()
  TreeSlot = createTreeSlot(this.tree)

  expectNumber = (_val: number) => {}
  expectString = (_val: string) => {}
  expectPaste = (_event: PasteEvent) => {}
  expectSubmit = (_event: SubmitEvent) => {}
  expectSelect = (_index: number, _option: SelectOption | null) => {}
  expectMouse = (_event: MouseEvent) => {}
  expectImage = (_image: NativeImage) => {}
  expectVideo = (_metadata: VideoMetadata) => {}
  expectVoid = () => {}

  <template>
    {{! @glint-expect-error: width cannot be a boolean }}
    <Box @width={{true}} />

    {{! @glint-expect-error: unknown arg on Box }}
    <Box @unknownProp="nope" />

    {{! @glint-expect-error: A requires @href }}
    <A>Missing href</A>

    {{! @glint-expect-error: invalid slot name }}
    <this.BoundSlot @name="missing-slot" @label="x" />

    {{! @glint-expect-error: footer requires @input }}
    <this.TreeSlot @path="footer" />

    {{! @glint-expect-error: @onInput was removed in favor of {{on "input"}} }}
    <Input @onInput={{this.expectString}} />

    {{! @glint-expect-error: @onSubmit was removed in favor of {{on "submit"}} }}
    <Input @onSubmit={{this.expectString}} />

    {{! @glint-expect-error: @onPaste was removed in favor of {{on "paste"}} }}
    <Input @onPaste={{this.expectPaste}} />

    {{! @glint-expect-error: @onSubmit was removed on Textarea }}
    <Textarea @onSubmit={{this.expectSubmit}} />

    {{! @glint-expect-error: @onChange was removed on Select }}
    <Select @onChange={{this.expectSelect}} />

    {{! @glint-expect-error: @onMouseDown was removed on Box }}
    <Box @onMouseDown={{this.expectMouse}} />

    {{! @glint-expect-error: @onLoad was removed on Image }}
    <Image @onLoad={{this.expectImage}} />

    {{! @glint-expect-error: @onReady was removed on Video }}
    <Video @onReady={{this.expectVideo}} />

    {{! @glint-expect-error: Solid-style @on:custom prop was removed }}
    <Box @on:custom={{this.expectVoid}} />

    {{! @glint-expect-error: Input input event passes string, not number }}
    <Input {{on "input" this.expectNumber}} />

    {{! @glint-expect-error: Input submit event passes string, not number }}
    <Input {{on "submit" this.expectNumber}} />

    {{! @glint-expect-error: Textarea submit event passes SubmitEvent, not string }}
    <Textarea {{on "submit" this.expectString}} />

    {{! @glint-expect-error: Select select passes index: number, not string }}
    <Select {{on "select" this.expectString}} />

    {{! @glint-expect-error: Select itemSelected passes index: number, not string }}
    <Select {{on "itemSelected" this.expectString}} />

    {{! @glint-expect-error: TabSelect change passes index: number, not string }}
    <TabSelect {{on "change" this.expectString}} />

    {{! @glint-expect-error: Box mousedown passes MouseEvent, not string }}
    <Box {{on "mousedown" this.expectString}} />

    {{! @glint-expect-error: OpenTUI on modifier does not accept passive option }}
    <Input {{on "input" this.expectString passive=true}} />
  </template>
}
`,
    })

    // Passes ONLY when every @glint-expect-error suppresses a real Glint diagnostic.
    if (expectErrorResult.status !== 0) {
      throw new Error(
        `ember-tsc failed (${expectErrorResult.status}):\n${expectErrorResult.stdout}\n${expectErrorResult.stderr}`,
      )
    }
    expect(expectErrorResult.status).toBe(0)

    const unguardedFailure = runEmberTscOnFiles({
      "negative-unguarded.gts": `
import Component from "@glimmer/component"
import { Box } from "@opentui/ember"

export class InvalidBoxWidth extends Component {
  <template>
    <Box @width={{true}} />
  </template>
}
`,
    })

    expect(unguardedFailure.status).not.toBe(0)
    expect(`${unguardedFailure.stdout}\n${unguardedFailure.stderr}`).toContain("error TS")
  })
})
