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
import { SlotTree, type BoxRenderable, type KeyEvent } from "@opentui/core"
import {
  A,
  B,
  Box,
  Br,
  Dynamic,
  ErrorBoundary,
  Input,
  Portal,
  Select,
  Span,
  Text,
  TimeToFirstDraw,
  createEmberSlotRegistry,
  createSlot,
  createTreeSlot,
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

  captureBox = (_el: BoxRenderable) => {}
  handleKey = (_key: KeyEvent) => {}
  handleResize = (_w: number, _h: number) => {}
  handleInput = (_val: string) => {}

  <template>
    <Box
      @width={{20}}
      @height={{10}}
      @style={{hash border=true}}
      {{ref this.captureBox}}
      {{onKey this.handleKey}}
      {{onResize this.handleResize scope="element"}}
    >
      <Text>
        <B>Bold</B> <Span @fg="red">Red</Span> <Br /> <A @href="https://example.com">Link</A>
      </Text>
      <Input @focused={{true}} @onInput={{this.handleInput}} />
      <Select @options={{this.selectOptions}} />
      <TimeToFirstDraw @label="TTFD" />
      <Dynamic @component={{this.ChildComp}} @props={{this.childArgs}} />
      <Portal>
        <Text>In portal</Text>
      </Portal>
      <ErrorBoundary @component={{this.ChildComp}} @args={{this.childArgs}}>
        <:fallback as |err reset|>
          <Text>{{err.message}}</Text>
        </:fallback>
      </ErrorBoundary>
      <this.BoundSlot @name="status" @label="ok" />
      <this.TreeSlot @path="footer" @input={{this.footerInput}} />
      <box border><text>Lowercase</text></box>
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
import { SlotTree } from "@opentui/core"
import {
  A,
  Box,
  createEmberSlotRegistry,
  createSlot,
  createTreeSlot,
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
