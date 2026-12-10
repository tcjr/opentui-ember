import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { registerDestructor } from "@ember/destroyable"
import {
  Renderable,
  TextAttributes,
  getLinkId,
  parseColor,
  type OptimizedBuffer,
  type ScrollbackRenderContext,
} from "@opentui/core"
import { createTestRenderer } from "@opentui/core/testing"
import {
  A,
  Box,
  Br,
  Span,
  Text,
  createRoot,
  createScrollbackWriter,
  settled,
  useRenderer,
  useTerminalDimensions,
  writeEmberToScrollback,
  type EmberScrollbackWriterOptions,
} from "../index.js"

let testSetup: Awaited<ReturnType<typeof createTestRenderer>> | null = null
const decoder = new TextDecoder()
const splitFooter = {
  width: 40,
  height: 10,
  screenMode: "split-footer",
  footerHeight: 4,
  externalOutputMode: "capture-stdout",
  consoleMode: "disabled",
} as const

type QueuedSnapshotCommit = {
  snapshot: OptimizedBuffer
  rowColumns: number
  startOnNewLine: boolean
  trailingNewline: boolean
}

function claimSingleCommit(renderer: Awaited<ReturnType<typeof createTestRenderer>>["renderer"]): QueuedSnapshotCommit {
  const commits = (renderer as any).externalOutputQueue.claim() as QueuedSnapshotCommit[]
  expect(commits).toHaveLength(1)
  return commits[0]!
}

function claimCommits(renderer: Awaited<ReturnType<typeof createTestRenderer>>["renderer"]): QueuedSnapshotCommit[] {
  return (renderer as any).externalOutputQueue.claim() as QueuedSnapshotCommit[]
}

describe("Ember createScrollbackWriter and writeEmberToScrollback", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = null
    }
  })

  it("creates styled snapshot commits from Ember components", async () => {
    testSetup = await createTestRenderer(splitFooter)

    class StyledNotice extends Component {
      boldAttr = TextAttributes.BOLD
      <template>
        <Text><Span @fg="red" @attributes={{this.boldAttr}}>Alert</Span> <A @href="https://example.com/docs">Docs</A></Text>
      </template>
    }

    testSetup.renderer.writeToScrollback(createScrollbackWriter(StyledNotice, { width: 20 }))
    const commit = claimSingleCommit(testSetup.renderer)

    try {
      const committedText = decoder.decode(commit.snapshot.getRealCharBytes(true))
      const committedSpans = commit.snapshot.getSpanLines().flatMap((line) => line.spans)

      expect(committedText).toContain("Alert Docs")

      const alertSpan = committedSpans.find((span) => span.text.includes("Alert"))
      expect(alertSpan).toBeDefined()
      expect(alertSpan?.fg.equals(parseColor("red"))).toBe(true)
      expect((alertSpan?.attributes ?? 0) & TextAttributes.BOLD).toBe(TextAttributes.BOLD)

      const hasLinkAttributes = commit.snapshot.withBuffers((cells) =>
        cells.attributes.some((attributes) => getLinkId(attributes) > 0),
      )
      expect(hasLinkAttributes).toBe(true)
    } finally {
      commit.snapshot.destroy()
    }
  })

  it("converges reactive snapshot dimensions for useRenderer and useTerminalDimensions during auto-height", async () => {
    testSetup = await createTestRenderer(splitFooter)

    class DimensionsComp extends Component {
      renderer = useRenderer(this)
      dims = useTerminalDimensions(this)

      <template>
        <Text>{{this.renderer.width}}x{{this.renderer.height}}<Br />{{this.dims.width}}x{{this.dims.height}}</Text>
      </template>
    }

    testSetup.renderer.writeToScrollback(createScrollbackWriter(DimensionsComp, { width: 12 }))
    const commit = claimSingleCommit(testSetup.renderer)

    try {
      const committedText = decoder.decode(commit.snapshot.getRealCharBytes(true))
      expect(commit.snapshot.height).toBe(2)
      expect(
        committedText
          .trimEnd()
          .split("\n")
          .map((line) => line.trimEnd()),
      ).toEqual(["12x2", "12x2"])
    } finally {
      commit.snapshot.destroy()
    }
  })

  it("writeEmberToScrollback wraps writer creation and runs destructors on teardown", async () => {
    testSetup = await createTestRenderer(splitFooter)
    let cleanupCalls = 0

    class WrapperComp extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        registerDestructor(this, () => {
          cleanupCalls += 1
        })
      }
      <template>
        <Text>wrapper output</Text>
      </template>
    }

    writeEmberToScrollback(testSetup.renderer, WrapperComp, {
      width: 20,
      rowColumns: 7,
      startOnNewLine: false,
      trailingNewline: false,
    })

    expect(cleanupCalls).toBe(1)
    const commit = claimSingleCommit(testSetup.renderer)

    try {
      expect(decoder.decode(commit.snapshot.getRealCharBytes(true))).toContain("wrapper output")
      expect(commit.rowColumns).toBe(7)
      expect(commit.startOnNewLine).toBe(false)
      expect(commit.trailingNewline).toBe(false)
    } finally {
      commit.snapshot.destroy()
    }
  })

  it.each([
    ["width", { width: Number.NaN }],
    ["height", { height: Number.POSITIVE_INFINITY }],
  ] as const)("rejects a non-finite %s before rendering", async (axis, options) => {
    testSetup = await createTestRenderer(splitFooter)
    let rendered = false

    expect(() =>
      writeEmberToScrollback(
        testSetup!.renderer,
        () => {
          rendered = true
          return class extends Component {
            <template>
              <Text>never</Text>
            </template>
          }
        },
        options,
      ),
    ).toThrow(`createScrollbackWriter requires a finite ${axis}`)
    expect(rendered).toBe(false)
    expect(claimCommits(testSetup.renderer)).toEqual([])
  })

  it("releases every renderable when the component throws", async () => {
    testSetup = await createTestRenderer(splitFooter)
    const registered = new Set(Renderable.renderablesByNumber.keys())

    class BrokenComp extends Component {
      get boom(): string {
        throw new Error("node failed")
      }
      <template>
        <Text>{{this.boom}}</Text>
      </template>
    }

    // Public renderComponent does not associate partially constructed components when initial sync throws,
    // so scrollback teardown guarantees all native Renderables are freed and subsequent writes still succeed.
    expect(() => writeEmberToScrollback(testSetup!.renderer, BrokenComp)).toThrow("node failed")
    expect(new Set(Renderable.renderablesByNumber.keys())).toEqual(registered)
    expect(claimCommits(testSetup.renderer)).toEqual([])

    class NextComp extends Component {
      <template>
        <Text>next</Text>
      </template>
    }

    writeEmberToScrollback(testSetup.renderer, NextComp, { width: 4 })
    const commit = claimSingleCommit(testSetup.renderer)
    try {
      expect(decoder.decode(commit.snapshot.getRealCharBytes(true)).trim()).toBe("next")
    } finally {
      commit.snapshot.destroy()
    }
  })

  it("restores globalThis.document and releases renderables when scrollback teardown destructor throws", async () => {
    testSetup = await createTestRenderer(splitFooter)
    const registered = new Set(Renderable.renderablesByNumber.keys())
    const g = globalThis as Record<string | symbol, unknown>
    const stackKey = Symbol.for("opentui-ember/dom-document-stack")

    class BoomDestructorComp extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        registerDestructor(this, () => {
          throw new Error("scrollback-destructor-boom")
        })
      }
      <template>
        <Text>boom teardown</Text>
      </template>
    }

    expect(() => writeEmberToScrollback(testSetup!.renderer, BoomDestructorComp, { width: 20 })).toThrow(
      "scrollback-destructor-boom",
    )
    expect(g.document).toBeUndefined()
    expect(g[stackKey]).toBeUndefined()
    expect(new Set(Renderable.renderablesByNumber.keys())).toEqual(registered)
    for (const commit of claimCommits(testSetup.renderer)) {
      commit.snapshot.destroy()
    }
  })

  it.each([
    ["an explicit height", { height: 3 }, 3],
    ["auto-height that never settles", {}, 9],
  ] as const)("sizes the snapshot by %s", async (_name, options: EmberScrollbackWriterOptions, height: number) => {
    testSetup = await createTestRenderer(splitFooter)

    class GrowingComp extends Component {
      renderer = useRenderer(this)
      get lines(): string {
        return Array.from({ length: this.renderer.height + 1 }, (_, line) => `line ${line}`).join("\n")
      }
      <template>
        <Text @whiteSpace="pre">{{this.lines}}</Text>
      </template>
    }

    writeEmberToScrollback(testSetup.renderer, GrowingComp, { width: 10, ...options })
    const commit = claimSingleCommit(testSetup.renderer)
    try {
      expect(commit.snapshot.height).toBe(height)
      const rows = decoder.decode(commit.snapshot.getRealCharBytes(true)).trimEnd().split("\n")
      expect(rows.at(-1)).toBe(`line ${height - 1}`)
    } finally {
      commit.snapshot.destroy()
    }
  })

  it("wraps a continued first line using the queued tail column", async () => {
    testSetup = await createTestRenderer({
      width: 20,
      height: 10,
      screenMode: "split-footer",
      footerHeight: 4,
      externalOutputMode: "capture-stdout",
      consoleMode: "disabled",
    })

    class FirstLine extends Component {
      <template>
        <Text>12345678901234567</Text>
      </template>
    }
    class SecondLine extends Component {
      <template>
        <Text @whiteSpace="pre-wrap"> located</Text>
      </template>
    }

    writeEmberToScrollback(testSetup.renderer, FirstLine, {
      width: 20,
      startOnNewLine: false,
      trailingNewline: false,
    })

    writeEmberToScrollback(
      testSetup.renderer,
      (ctx: ScrollbackRenderContext) => {
        expect(ctx.tailColumn).toBe(17)
        return SecondLine
      },
      {
        width: 20,
        startOnNewLine: false,
        trailingNewline: false,
      },
    )

    const commits = claimCommits(testSetup.renderer)
    expect(commits).toHaveLength(2)
    const second = commits[1]!

    try {
      const text = decoder.decode(second.snapshot.getRealCharBytes(true))
      expect(second.snapshot.height).toBe(2)
      expect(text).toContain("located")
    } finally {
      for (const commit of commits) {
        commit.snapshot.destroy()
      }
    }
  })

  it("does not leave a disposed document breaking subsequent createRoot() mounts", async () => {
    testSetup = await createTestRenderer(splitFooter)

    class ScrollNotice extends Component {
      <template>
        <Text>Scrollback ok</Text>
      </template>
    }

    writeEmberToScrollback(testSetup.renderer, ScrollNotice, { width: 20 })
    for (const commit of claimCommits(testSetup.renderer)) {
      commit.snapshot.destroy()
    }

    class App extends Component {
      <template>
        <Box @flexDirection="column">
          <Text>Mounted after scrollback</Text>
          <Text>Second line after scrollback</Text>
        </Box>
      </template>
    }

    const root = createRoot(testSetup.renderer)
    root.render(App)
    await settled()
    await testSetup.renderOnce()

    const frame = testSetup.captureCharFrame()
    expect(frame).toContain("Mounted after scrollback")
    expect(frame).toContain("Second line after scrollback")
  })
})
