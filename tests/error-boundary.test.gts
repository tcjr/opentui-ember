import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import { registerDestructor } from "@ember/destroyable"
import { precompileTemplate } from "@ember/template-compilation"
import { tracked } from "@glimmer/tracking"
import { createTestRenderer } from "@opentui/core/testing"
import { Box, ErrorBoundary, Text, createRoot, settled, testRender } from "../index.js"

let testSetup: Awaited<ReturnType<typeof testRender>> | undefined

describe("Ember Renderer - ErrorBoundary and Root Isolation", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = undefined
    }
  })

  it("catches errors in @component and renders @fallback component, function, or named <:fallback> block", async () => {
    const capturedErrors: string[] = []

    class BrokenComponent extends Component<{ Args: { label: string } }> {
      constructor(owner: any, args: { label: string }) {
        super(owner, args)
        throw new Error(`Boom: ${args.label}`)
      }
      <template>
        <Text>Never shown</Text>
      </template>
    }

    class FallbackComp extends Component<{ Args: { error: Error; reset: () => void } }> {
      <template>
        <Text>ComponentFallback: {{@error.message}}</Text>
      </template>
    }

    class App extends Component {
      BrokenComponent = BrokenComponent
      FallbackComp = FallbackComp
      brokenArgs = { label: "initial" }
      fallbackFn = (err: Error) => `FnFallback: ${err.message}`
      handleError = (err: Error) => {
        capturedErrors.push(err.message)
      }

      <template>
        <Box @flexDirection="column">
          <ErrorBoundary
            @component={{this.BrokenComponent}}
            @args={{this.brokenArgs}}
            @fallback={{this.FallbackComp}}
            @onError={{this.handleError}}
          />
          <ErrorBoundary
            @component={{this.BrokenComponent}}
            @args={{this.brokenArgs}}
            @fallback={{this.fallbackFn}}
          />
          <ErrorBoundary @component={{this.BrokenComponent}} @args={{this.brokenArgs}}>
            <:fallback as |err|>
              <Text>BlockFallback: {{err.message}}</Text>
            </:fallback>
          </ErrorBoundary>
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 50, height: 10 })
    await testSetup.renderOnce()
    const frame = testSetup.captureCharFrame()

    expect(frame).toContain("ComponentFallback: Boom: initial")
    expect(frame).toContain("FnFallback: Boom: initial")
    expect(frame).toContain("BlockFallback: Boom: initial")
    expect(capturedErrors).toEqual(["Boom: initial"])
  })

  it("supports reset() recovery and cleans up failed sub-roots", async () => {
    let shouldThrow = true
    let resetBoundary: (() => void) | undefined
    let destructors = 0

    class Recoverable extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        registerDestructor(this, () => {
          destructors += 1
        })
      }
      get content(): string {
        if (shouldThrow) {
          throw new Error("Transient failure")
        }
        return "Recovered OK"
      }
      <template>
        <Text>{{this.content}}</Text>
      </template>
    }

    class App extends Component {
      Recoverable = Recoverable
      captureReset = (reset: () => void) => {
        resetBoundary = reset
        return ""
      }

      <template>
        <Box @flexDirection="column">
          <ErrorBoundary @component={{this.Recoverable}}>
            <:fallback as |err reset|>
              <Text>{{this.captureReset reset}}Failed: {{err.message}}</Text>
            </:fallback>
          </ErrorBoundary>
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 40, height: 5 })
    await testSetup.renderOnce()
    expect(testSetup.captureCharFrame()).toContain("Failed: Transient failure")
    expect(destructors).toBe(1)
    expect(resetBoundary).toBeDefined()

    shouldThrow = false
    resetBoundary!()
    await testSetup.settled()
    await testSetup.renderOnce()
    expect(testSetup.captureCharFrame()).toContain("Recovered OK")
    expect(testSetup.captureCharFrame()).not.toContain("Failed:")
  })

  it("isolates errors on reactive updates and nested ErrorBoundaries", async () => {
    class ReactiveState {
      @tracked triggerInner = false
    }
    const state = new ReactiveState()

    class InnerTarget extends Component<{ Args: { state: ReactiveState } }> {
      get text(): string {
        if (this.args.state.triggerInner) {
          throw new Error("Inner reactive boom")
        }
        return "Inner healthy"
      }

      <template>
        <Text>{{this.text}}</Text>
      </template>
    }

    class OuterTarget extends Component<{ Args: { state: ReactiveState } }> {
      InnerTarget = InnerTarget
      get innerArgs() {
        return { state: this.args.state }
      }

      <template>
        <Box @flexDirection="column">
          <Text>Outer healthy</Text>
          <ErrorBoundary @component={{this.InnerTarget}} @args={{this.innerArgs}}>
            <:fallback as |err|>
              <Text>Inner boundary: {{err.message}}</Text>
            </:fallback>
          </ErrorBoundary>
        </Box>
      </template>
    }

    class App extends Component {
      OuterTarget = OuterTarget
      outerArgs = { state }

      <template>
        <ErrorBoundary @component={{this.OuterTarget}} @args={{this.outerArgs}}>
          <:fallback as |err|>
            <Text>Outer boundary: {{err.message}}</Text>
          </:fallback>
        </ErrorBoundary>
      </template>
    }

    testSetup = await testRender(App, { width: 45, height: 6 })
    await testSetup.renderOnce()
    expect(testSetup.captureCharFrame()).toContain("Outer healthy")
    expect(testSetup.captureCharFrame()).toContain("Inner healthy")

    state.triggerInner = true
    await testSetup.settled()
    await testSetup.renderOnce()

    const frame = testSetup.captureCharFrame()
    expect(frame).toContain("Outer healthy")
    expect(frame).toContain("Inner boundary: Inner reactive boom")
    expect(frame).not.toContain("Outer boundary:")
  })

  it("cleans up root on mount throw and allows createRoot() retry", async () => {
    const setup = await createTestRenderer({ width: 30, height: 5 })
    try {
      let broken = true
      const Target = setComponentTemplate(
        precompileTemplate(`<Text>{{this.value}}</Text>`, { strictMode: true, scope: () => ({ Text }) }),
        class extends Component {
          get value() {
            if (broken) throw new Error("root-boom")
            return "root-healthy"
          }
        },
      )

      const root = createRoot(setup.renderer)
      expect(() => root.render(Target)).toThrow("root-boom")
      expect(setup.renderer.root.getChildren()).toHaveLength(0)

      broken = false
      root.render(Target)
      await settled()
      await setup.renderOnce()
      expect(setup.captureCharFrame()).toContain("root-healthy")
    } finally {
      if (!setup.renderer.isDestroyed) {
        setup.renderer.destroy()
      }
      await setup.renderer.closed
    }
  })
})
