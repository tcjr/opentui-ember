import { describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { registerDestructor } from "@ember/destroyable"
import { service } from "@ember/service"
import { tracked } from "@glimmer/tracking"
import { createTestRenderer } from "@opentui/core/testing"
import { Box, Text, createRoot, render, settled, useKeyboard, type RendererService } from "../index.js"

describe("Ember Renderer - Destroy & Crash Safety", () => {
  it("disposes Ember root synchronously when renderer is destroyed during active interval updates", async () => {
    const testSetup = await createTestRenderer({ width: 40, height: 20 })

    let cleanupCalls = 0
    let destroyEvents = 0
    let intervalTicks = 0
    let intervalTicksAfterDestroy = 0
    let destroyCalled = false

    testSetup.renderer.on("destroy", () => {
      destroyEvents += 1
    })

    class AppState {
      @tracked lines: string[] = []
    }
    const state = new AppState()

    class App extends Component {
      state = state
      interval: ReturnType<typeof setInterval> | undefined

      constructor(owner: any, args: any) {
        super(owner, args)
        this.interval = setInterval(() => {
          intervalTicks += 1
          if (destroyCalled) {
            intervalTicksAfterDestroy += 1
          }
          state.lines = [...state.lines, `Line ${state.lines.length + 1}`]
        }, 5)

        registerDestructor(this, () => {
          cleanupCalls += 1
          if (this.interval) {
            clearInterval(this.interval)
            this.interval = undefined
          }
        })
      }

      <template>
        <Box @flexDirection="column" @border={{true}} @borderStyle="single">
          <Text>Ember destroy repro</Text>
          {{#each this.state.lines key="@identity" as |line|}}
            <Text>{{line}}</Text>
          {{/each}}
        </Box>
      </template>
    }

    try {
      await render(App, testSetup.renderer)
      await testSetup.renderOnce()
      await new Promise((resolve) => setTimeout(resolve, 25))
      await testSetup.renderOnce()

      destroyCalled = true
      testSetup.renderer.destroy()

      // Subsequent render onto destroyed renderer is a safe no-op
      await render(App, testSetup.renderer)

      await new Promise((resolve) => setTimeout(resolve, 25))
      const ticksSoon = intervalTicks
      await new Promise((resolve) => setTimeout(resolve, 40))

      expect(destroyEvents).toBe(1)
      expect(cleanupCalls).toBe(1)
      expect(testSetup.renderer.isDestroyed).toBe(true)
      expect(intervalTicks).toBe(ticksSoon)
      expect(intervalTicksAfterDestroy).toBeLessThanOrEqual(1)
    } finally {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
    }
  })

  it("handles rapid mount/re-render/destroy in the same tick and destroy during settled()", async () => {
    const setup1 = await createTestRenderer({ width: 20, height: 5 })
    const setup2 = await createTestRenderer({ width: 20, height: 5 })
    let destructorCalls = 0

    class Simple extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        registerDestructor(this, () => {
          destructorCalls += 1
        })
      }
      <template>
        <Box><Text>Rapid</Text></Box>
      </template>
    }

    try {
      const root1 = createRoot(setup1.renderer)
      root1.render(Simple)
      root1.render(Simple)
      setup1.renderer.destroy()
      await settled()
      expect(setup1.renderer.isDestroyed).toBe(true)
      expect(destructorCalls).toBe(2)

      const root2 = createRoot(setup2.renderer)
      root2.render(Simple)
      const pendingSettled = settled()
      setup2.renderer.destroy()
      await pendingSettled
      expect(setup2.renderer.isDestroyed).toBe(true)
      expect(destructorCalls).toBe(3)
    } finally {
      if (!setup1.renderer.isDestroyed) setup1.renderer.destroy()
      if (!setup2.renderer.isDestroyed) setup2.renderer.destroy()
      await Promise.all([setup1.renderer.closed, setup2.renderer.closed])
    }
  })

  it("handles renderer.destroy() triggered inside a keyboard event handler and isolates concurrent roots", async () => {
    const setupA = await createTestRenderer({ width: 20, height: 5 })
    const setupB = await createTestRenderer({ width: 20, height: 5 })
    let cleanedA = 0
    let cleanedB = 0

    class AppA extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        registerDestructor(this, () => {
          cleanedA += 1
        })
        useKeyboard(this, (key) => {
          if (key.name === "q") {
            setupA.renderer.destroy()
          }
        })
      }
      <template>
        <Text>Root A</Text>
      </template>
    }

    class AppB extends Component {
      @tracked count = 0
      constructor(owner: any, args: any) {
        super(owner, args)
        registerDestructor(this, () => {
          cleanedB += 1
        })
        useKeyboard(this, (key) => {
          if (key.name === "b") {
            this.count += 1
          }
        })
      }
      <template>
        <Text>Root B: {{this.count}}</Text>
      </template>
    }

    try {
      await render(AppA, setupA.renderer)
      await render(AppB, setupB.renderer)

      setupA.mockInput.pressKey("q")
      expect(setupA.renderer.isDestroyed).toBe(true)
      expect(cleanedA).toBe(1)
      expect(setupB.renderer.isDestroyed).toBe(false)
      expect(cleanedB).toBe(0)

      setupB.mockInput.pressKey("b")
      await settled()
      await setupB.renderOnce()
      expect(setupB.captureCharFrame()).toContain("Root B: 1")
    } finally {
      if (!setupA.renderer.isDestroyed) setupA.renderer.destroy()
      if (!setupB.renderer.isDestroyed) setupB.renderer.destroy()
      await Promise.all([setupA.renderer.closed, setupB.renderer.closed])
    }
  })

  it("cleans up root on mount throw and allows createRoot() retry", async () => {
    const setup = await createTestRenderer({ width: 30, height: 5 })
    try {
      let broken = true

      class Target extends Component {
        get value() {
          if (broken) throw new Error("root-boom")
          return "root-healthy"
        }

        <template>
          <Text>{{this.value}}</Text>
        </template>
      }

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

  it("restores globalThis.document and root wrapper when a component destructor throws", async () => {
    const setup = await createTestRenderer({ width: 30, height: 5 })
    const g = globalThis as Record<string | symbol, unknown>
    const stackKey = Symbol.for("@opentui/ember/dom-document-stack")

    class BoomUnmount extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        registerDestructor(this, () => {
          throw new Error("unmount-destructor-boom")
        })
      }
      <template>
        <Text>boom-unmount</Text>
      </template>
    }

    class BadOld extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        registerDestructor(this, () => {
          throw new Error("old-destructor-boom")
        })
      }
      <template>
        <Text>old</Text>
      </template>
    }

    class GoodNew extends Component {
      <template>
        <Text>recovered-new</Text>
      </template>
    }

    try {
      const root1 = createRoot(setup.renderer)
      root1.render(BoomUnmount)
      expect(() => root1.unmount()).toThrow("unmount-destructor-boom")
      expect(g.document).toBeUndefined()
      expect(g[stackKey]).toBeUndefined()

      const root2 = createRoot(setup.renderer)
      root2.render(BadOld)
      expect(() => root2.render(GoodNew)).toThrow("old-destructor-boom")

      root2.render(GoodNew)
      await settled()
      await setup.renderOnce()
      expect(setup.captureCharFrame()).toContain("recovered-new")
      root2.unmount()
      expect(g.document).toBeUndefined()
      expect(g[stackKey]).toBeUndefined()
    } finally {
      if (!setup.renderer.isDestroyed) {
        setup.renderer.destroy()
      }
      await setup.renderer.closed
    }
  })

  it('exposes OpenTUIOwner renderer service via @service("opentui-renderer")', async () => {
    const setup = await createTestRenderer({ width: 30, height: 5 })
    let resolvedRenderer: unknown

    class ServiceReader extends Component {
      @service("opentui-renderer") declare rendererService: RendererService

      get hasRenderer() {
        resolvedRenderer = this.rendererService.renderer
        return this.rendererService.renderer ? "yes" : "no"
      }

      <template>
        <Text>HasRenderer:{{this.hasRenderer}}</Text>
      </template>
    }

    try {
      await render(ServiceReader, setup.renderer)
      await setup.renderOnce()
      expect(resolvedRenderer).toBe(setup.renderer)
      expect(setup.captureCharFrame()).toContain("HasRenderer:yes")
    } finally {
      if (!setup.renderer.isDestroyed) {
        setup.renderer.destroy()
      }
      await setup.renderer.closed
    }
  })
})
