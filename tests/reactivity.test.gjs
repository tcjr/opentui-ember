import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { fn, hash } from "@ember/helper"
import { on } from "@ember/modifier"
import { cached, tracked } from "@glimmer/tracking"
import { ManualClock } from "@opentui/core/testing"
import {
  Box,
  Input,
  Text,
  onAnimationTick,
  testRender,
  useKeyboard,
  useRenderer,
  useTerminalDimensions,
} from "../index.js"

let testSetup

describe("Pure .gjs reactivity and template syntax", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = undefined
    }
  })

  it("supports @tracked, @cached, {{fn}}, {{hash}}, {{on}}, and template-only components in .gjs", async () => {
    const Badge = <template>
      <Text @fg="cyan">[{{@label}}]</Text>
    </template>

    let triggerIncrement
    let customEventPayloads = []

    class GjsCounter extends Component {
      @tracked count = 1
      @tracked multiplier = 3
      @tracked inputValue = ""

      constructor(owner, args) {
        super(owner, args)
        triggerIncrement = this.increment
      }

      @cached
      get product() {
        return this.count * this.multiplier
      }

      increment = (step) => {
        this.count += step
      }

      handleInput = (val) => {
        this.inputValue = val
      }

      handleCustom = (payload) => {
        customEventPayloads.push(payload)
      }

      <template>
        <Box @id="gjs-box" @flexDirection="column" @style={{hash border=true width=30 height=8}} {{on "ping" this.handleCustom}}>
          <Badge @label="gjs" />
          <Text>Count: {{this.count}} Product: {{this.product}}</Text>
          <Input @id="gjs-input" @focused={{true}} @onInput={{this.handleInput}} />
          <Text>Typed: {{this.inputValue}}</Text>
          <Box @id="btn" {{on "activate" (fn this.increment 2)}} />
        </Box>
      </template>
    }

    testSetup = await testRender(GjsCounter, { width: 34, height: 10 })
    await testSetup.renderOnce()

    let frame = testSetup.captureCharFrame()
    expect(frame).toContain("[gjs]")
    expect(frame).toContain("Count: 1 Product: 3")

    const btn = testSetup.renderer.root.findDescendantById("btn")
    btn.emit("activate")
    await testSetup.settled()
    await testSetup.renderOnce()

    frame = testSetup.captureCharFrame()
    expect(frame).toContain("Count: 3 Product: 9")

    const box = testSetup.renderer.root.getRenderable("gjs-box")
    box.emit("ping", "hello-gjs")
    expect(customEventPayloads).toEqual(["hello-gjs"])

    await testSetup.mockInput.typeText("abc")
    await testSetup.settled()
    await testSetup.renderOnce()
    expect(testSetup.captureCharFrame()).toContain("Typed: abc")

    triggerIncrement(5)
    await testSetup.settled()
    await testSetup.renderOnce()
    expect(testSetup.captureCharFrame()).toContain("Count: 8 Product: 24")
  })

  it("supports useTerminalDimensions, useRenderer, useKeyboard, and onAnimationTick in .gjs", async () => {
    const clock = new ManualClock()
    const keys = []
    let observedRendererWidth = 0

    class ReactiveHooksApp extends Component {
      dimensions = useTerminalDimensions(this)
      @tracked ticks = 0
      @tracked fps = 20

      constructor(owner, args) {
        super(owner, args)
        const renderer = useRenderer(this)
        observedRendererWidth = renderer.width

        useKeyboard(this, (key) => {
          keys.push(key.name)
        })

        onAnimationTick(
          this,
          () => this.fps,
          (_dt, tickCount) => {
            this.ticks += tickCount
          },
        )
      }

      <template>
        <Box @flexDirection="column">
          <Text>Size: {{this.dimensions.width}}x{{this.dimensions.height}}</Text>
          <Text>Ticks: {{this.ticks}}</Text>
        </Box>
      </template>
    }

    testSetup = await testRender(ReactiveHooksApp, { width: 25, height: 6, clock })
    await testSetup.renderOnce()

    expect(observedRendererWidth).toBe(25)
    expect(testSetup.captureCharFrame()).toContain("Size: 25x6")

    testSetup.resize(40, 12)
    await testSetup.settled()
    await testSetup.renderOnce()
    expect(testSetup.captureCharFrame()).toContain("Size: 40x12")

    testSetup.mockInput.pressKey("k")
    expect(keys).toEqual(["k"])

    clock.advance(100)
    await testSetup.settled()
    await testSetup.renderOnce()
    expect(testSetup.captureCharFrame()).toContain("Ticks: 2")
  })
})
