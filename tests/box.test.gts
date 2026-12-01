import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { array, hash } from "@ember/helper"
import { tracked } from "@glimmer/tracking"
import { BoxRenderable, RGBA, TextAttributes, type TextNodeRenderable } from "@opentui/core"
import { Box, Span, ref, Text, testRender } from "../index.js"

let testSetup: Awaited<ReturnType<typeof testRender>> | undefined

describe("Box Component", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = undefined
    }
  })

  it("supports focusable prop and controlled focus state", async () => {
    let boxRef: BoxRenderable | undefined

    class FocusState {
      @tracked focused = false
    }
    const state = new FocusState()

    class App extends Component {
      state = state
      setRef = (el: BoxRenderable) => {
        boxRef = el
      }

      <template>
        <Box
          @ref={{this.setRef}}
          @focusable={{true}}
          @focused={{this.state.focused}}
          @style={{hash width=10 height=5 border=true}}
        />
      </template>
    }

    testSetup = await testRender(App, { width: 15, height: 8 })
    await testSetup.renderOnce()

    expect(boxRef).toBeInstanceOf(BoxRenderable)
    expect(boxRef!.focusable).toBe(true)
    expect(boxRef!.focused).toBe(false)

    state.focused = true
    await testSetup.settled()
    await testSetup.renderOnce()
    expect(boxRef!.focused).toBe(true)

    state.focused = false
    await testSetup.settled()
    await testSetup.renderOnce()
    expect(boxRef!.focused).toBe(false)
  })

  it("supports {{ref}} modifier on Box and Text", async () => {
    let boxRef: BoxRenderable | undefined

    class App extends Component {
      capture = (el: BoxRenderable) => {
        boxRef = el
      }

      <template>
        <Box @width={{12}} @height={{4}} @border={{true}} {{ref this.capture}}>
          <Text>Modified</Text>
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 15, height: 6 })
    await testSetup.renderOnce()

    expect(boxRef).toBeInstanceOf(BoxRenderable)
    expect(boxRef!.width).toBe(12)
    expect(testSetup.captureCharFrame()).toContain("Modified")
  })

  it("blends transparent border foreground against the box background", async () => {
    const panel = RGBA.fromHex("#123456")
    const transparentBorder = RGBA.fromInts(0, 0, 0, 0)

    class App extends Component {
      panel = panel
      transparentBorder = transparentBorder

      <template>
        <Box
          @width={{6}}
          @height={{3}}
          @border={{array "left"}}
          @borderStyle="heavy"
          @borderColor={{this.transparentBorder}}
          @backgroundColor={{this.panel}}
        />
      </template>
    }

    testSetup = await testRender(App, { width: 8, height: 5 })
    await testSetup.renderOnce()

    testSetup.renderer.currentRenderBuffer.withBuffers((cells) => {
      expect(cells.char[0]).toBe("┃".codePointAt(0)!)
      expect({
        fg: RGBA.fromArray(cells.fg.slice(0, 4)).toInts(),
        bg: RGBA.fromArray(cells.bg.slice(0, 4)).toInts(),
      }).toEqual({
        fg: panel.toInts(),
        bg: panel.toInts(),
      })
    })
  })

  it("auto-enables border when borderStyle, borderColor, or focusedBorderColor is set", async () => {
    class App extends Component {
      <template>
        <Box @flexDirection="column" @width={{24}} @height={{15}}>
          <Box @width={{20}} @height={{4}} @borderStyle="single">
            <Text>With Style</Text>
          </Box>
          <Box @width={{20}} @height={{4}} @borderColor="cyan">
            <Text>With Color</Text>
          </Box>
          <Box @width={{20}} @height={{4}} @focusedBorderColor="yellow">
            <Text>With Focus Color</Text>
          </Box>
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 26, height: 16 })
    await testSetup.renderOnce()
    const frame = testSetup.captureCharFrame()

    expect(frame).toContain("┌")
    expect(frame).toContain("With Style")
    expect(frame).toContain("With Color")
    expect(frame).toContain("With Focus Color")
  })

  it("preserves ...attributes across reactive @args updates and resets Span @attributes when cleared", async () => {
    class AttrState {
      @tracked width = 12
      @tracked attrs: number | undefined = TextAttributes.BOLD | TextAttributes.UNDERLINE
    }
    const state = new AttrState()
    let boxRef: BoxRenderable | undefined
    let spanRef: TextNodeRenderable | undefined

    class App extends Component {
      state = state
      setBox = (el: BoxRenderable) => {
        boxRef = el
      }
      setSpan = (el: TextNodeRenderable) => {
        spanRef = el
      }

      <template>
        <Box id="attr-card" border="true" @width={{this.state.width}} @height={{4}} {{ref this.setBox}}>
          <Text>
            <Span @attributes={{this.state.attrs}} {{ref this.setSpan}}>Styled</Span>
          </Text>
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 24, height: 6 })
    await testSetup.renderOnce()

    expect(boxRef!.id).toBe("attr-card")
    expect(boxRef!.border).toBe(true)
    expect(boxRef!.width).toBe(12)
    expect(spanRef!.attributes).toBe(TextAttributes.BOLD | TextAttributes.UNDERLINE)

    state.width = 18
    state.attrs = undefined
    await testSetup.settled()
    await testSetup.renderOnce()

    expect(boxRef!.id).toBe("attr-card")
    expect(boxRef!.border).toBe(true)
    expect(boxRef!.width).toBe(18)
    expect(spanRef!.attributes).toBe(0)
  })
})
