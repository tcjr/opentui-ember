import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import { run } from "@ember/runloop"
import { precompileTemplate } from "@ember/template-compilation"
import type { ComponentLike } from "@glint/template"
import { tracked } from "@glimmer/tracking"
import type { BaseRenderable, BoxRenderable, ScrollBoxRenderable } from "@opentui/core"
import { createTestRenderer, createSpy } from "@opentui/core/testing"
import { Box, Dynamic, Portal, ScrollBox, Text, on, ref, testRender } from "../index.js"

let testSetup: Awaited<ReturnType<typeof testRender>> | undefined

describe("Ember Renderer - Dynamic, {{component}}, and Portal", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = undefined
    }
  })

  describe("<Dynamic> and {{component}}", () => {
    it("handles undefined, string tags, component classes, and switches between them", async () => {
      class BadgeA extends Component<{ Args: { label: string } }> {
        <template>
          <Text>BadgeA:{{@label}}</Text>
        </template>
      }
      class BadgeB extends Component<{ Args: { label: string } }> {
        <template>
          <Text>BadgeB:{{@label}}</Text>
        </template>
      }

      class DynamicState {
        @tracked target: any = undefined
        @tracked props: Record<string, unknown> = { label: "one", fg: "red" }
      }
      const state = new DynamicState()

      class App extends Component {
        state = state

        <template>
          <Box @id="dyn-host" @flexDirection="column">
            <Dynamic @component={{this.state.target}} @props={{this.state.props}}>
              Ignored or text
            </Dynamic>
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 30, height: 6 })
      await testSetup.renderOnce()
      const host = testSetup.renderer.root.getRenderable("dyn-host") as BoxRenderable
      expect(host.getChildren()).toHaveLength(0)

      state.target = "text"
      await testSetup.settled()
      await testSetup.renderOnce()
      expect(testSetup.captureCharFrame()).toContain("Ignored or text")

      state.target = BadgeA
      await testSetup.settled()
      await testSetup.renderOnce()
      expect(testSetup.captureCharFrame()).toContain("BadgeA:one")

      state.props = { label: "two", fg: "blue" }
      state.target = BadgeB
      await testSetup.settled()
      await testSetup.renderOnce()
      expect(testSetup.captureCharFrame()).toContain("BadgeB:two")

      state.target = undefined
      await testSetup.settled()
      await testSetup.renderOnce()
      expect(host.getChildren()).toHaveLength(0)
    })

    it("passes event handlers via {{on}} to Dynamic input and switches false {{#if}} between text and box", async () => {
      const onInputSpy = createSpy()

      class SwitchState {
        @tracked tag: "text" | "box" = "text"
        @tracked showNested = false
      }
      const state = new SwitchState()

      class App extends Component {
        state = state
        inputProps = { focused: true }
        handleInput = (val: string) => {
          onInputSpy(val)
        }

        <template>
          <Box @flexDirection="column">
            <Dynamic @component="input" @props={{this.inputProps}} {{on "input" this.handleInput}} />
            <Dynamic @component={{this.state.tag}}>
              {{#if this.state.showNested}}Never rendered{{/if}}
            </Dynamic>
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 25, height: 6 })
      await testSetup.mockInput.typeText("test")
      expect(onInputSpy.callCount()).toBe(4)
      expect(onInputSpy.calls[3]?.[0]).toBe("test")

      state.tag = "box"
      await testSetup.settled()
      await testSetup.renderOnce()
    })

    it("supports Ember's built-in {{component}} helper", async () => {
      const First = setComponentTemplate(
        precompileTemplate(`<Text>Helper First</Text>`, { strictMode: true, scope: () => ({ Text }) }),
        class extends Component {},
      ) as unknown as ComponentLike<{ Args: Record<string, never> }>
      const Second = setComponentTemplate(
        precompileTemplate(`<Text>Helper Second</Text>`, { strictMode: true, scope: () => ({ Text }) }),
        class extends Component {},
      ) as unknown as ComponentLike<{ Args: Record<string, never> }>

      class HelperState {
        @tracked useFirst = true
      }
      const state = new HelperState()

      class App extends Component {
        state = state
        get current() {
          return this.state.useFirst ? First : Second
        }

        <template>
          {{#let (component this.current) as |ActiveComp|}}
            <ActiveComp />
          {{/let}}
        </template>
      }

      testSetup = await testRender(App, { width: 25, height: 4 })
      await testSetup.renderOnce()
      expect(testSetup.captureCharFrame()).toContain("Helper First")

      state.useFirst = false
      await testSetup.settled()
      await testSetup.renderOnce()
      expect(testSetup.captureCharFrame()).toContain("Helper Second")
    })
  })

  describe("<Portal>", () => {
    it("renders to default root mount, custom mount, and multiple portals", async () => {
      class App extends Component {
        @tracked customMount: BoxRenderable | undefined = undefined
        setCustomMount = (el: BoxRenderable) => {
          this.customMount = el
        }

        <template>
          <Box @flexDirection="column">
            <Text>Main tree</Text>
            <Box {{ref this.setCustomMount}} />
            <Portal>
              <Text>Root portal</Text>
            </Portal>
            <Portal @mount={{this.customMount}}>
              <Box @border={{true}} @title="Portal Box">
                <Text>Custom mount content</Text>
              </Box>
            </Portal>
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 35, height: 10 })
      await testSetup.settled()
      await testSetup.renderOnce()
      const frame = testSetup.captureCharFrame()
      expect(frame).toContain("Main tree")
      expect(frame).toContain("Root portal")
      expect(frame).toContain("Custom mount content")
      expect(testSetup.renderer.root.getChildren().length).toBeGreaterThanOrEqual(2)
    })

    it("cleans up portal children and destroys them on unmount", async () => {
      let portalScrollbox: ScrollBoxRenderable | undefined

      class PortalState {
        @tracked showPortal = true
      }
      const state = new PortalState()

      class App extends Component {
        state = state
        captureScrollbox = (el: ScrollBoxRenderable) => {
          portalScrollbox = el
        }

        <template>
          <Box>
            {{#if this.state.showPortal}}
              <Portal>
                <ScrollBox {{ref this.captureScrollbox}}>
                  <Text>Portal content</Text>
                </ScrollBox>
              </Portal>
            {{/if}}
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 25, height: 6 })
      await testSetup.renderOnce()
      expect(testSetup.captureCharFrame()).toContain("Portal content")
      expect(portalScrollbox?.isDestroyed).toBe(false)

      state.showPortal = false
      await testSetup.settled()
      await Promise.resolve()
      await testSetup.renderOnce()
      expect(testSetup.captureCharFrame()).not.toContain("Portal content")
      expect(portalScrollbox?.isDestroyed).toBe(true)
    })

    it("supports dynamic @mount retargeting within same scene and @ref callback", async () => {
      let refTarget: BoxRenderable | undefined
      let portalContainer: BoxRenderable | undefined

      class MountState {
        @tracked useCustom = false
      }
      const state = new MountState()

      class App extends Component {
        state = state
        setTarget = (el: BoxRenderable) => {
          refTarget = el
        }
        setPortalRef = (container: BoxRenderable) => {
          portalContainer = container
        }
        get mountPoint(): BaseRenderable | undefined {
          return this.state.useCustom ? refTarget : undefined
        }

        <template>
          <Box>
            <Box {{ref this.setTarget}}>
              <Text>Target base</Text>
            </Box>
            <Portal @mount={{this.mountPoint}} @ref={{this.setPortalRef}}>
              <Text>Moving portal</Text>
            </Portal>
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 30, height: 8 })
      await testSetup.renderOnce()
      expect(portalContainer).toBeDefined()
      expect(refTarget!.getChildren()).toHaveLength(1)
      expect(testSetup.captureCharFrame()).toContain("Moving portal")

      state.useCustom = true
      await testSetup.settled()
      await testSetup.renderOnce()
      expect(refTarget!.getChildren()).toHaveLength(2)
      expect(testSetup.captureCharFrame()).toContain("Moving portal")

      state.useCustom = false
      await testSetup.settled()
      await testSetup.renderOnce()
      expect(refTarget!.getChildren()).toHaveLength(1)
    })

    it("throws when retargeting a Portal with existing nodes between native scenes", async () => {
      const secondSetup = await createTestRenderer({ width: 20, height: 6 })

      try {
        class SceneState {
          @tracked mountTarget: BaseRenderable | undefined = undefined
        }
        const state = new SceneState()

        class App extends Component {
          state = state

          <template>
            <Box>
              <Portal @mount={{this.state.mountTarget}}>
                <Text>Scene-bound child</Text>
              </Portal>
            </Box>
          </template>
        }

        testSetup = await testRender(App, { width: 25, height: 6 })
        await testSetup.renderOnce()
        expect(testSetup.captureCharFrame()).toContain("Scene-bound child")

        expect(() => {
          run(() => {
            state.mountTarget = secondSetup.renderer.root
          })
        }).toThrow("Cannot retarget a Portal with existing nodes between native scenes")
      } finally {
        if (!secondSetup.renderer.isDestroyed) {
          secondSetup.renderer.destroy()
        }
        await secondSetup.renderer.closed
      }
    })

    it("renders children into another native scene initially and after empty-portal cross-scene switch", async () => {
      const secondSetup = await createTestRenderer({ width: 30, height: 6 })

      try {
        class CrossSceneState {
          @tracked target: BaseRenderable = secondSetup.renderer.root
          @tracked showChild = false
        }
        const state = new CrossSceneState()

        class App extends Component {
          state = state
          otherSceneMount = secondSetup.renderer.root

          <template>
            <Box>
              <Portal @mount={{this.otherSceneMount}}>
                <Box @border={{true}}>
                  <Text>InOtherScene</Text>
                </Box>
              </Portal>
              <Portal @mount={{this.state.target}}>
                {{#if this.state.showChild}}
                  <Box><Text>SwitchedSceneChild</Text></Box>
                {{/if}}
              </Portal>
            </Box>
          </template>
        }

        testSetup = await testRender(App, { width: 30, height: 6 })
        await testSetup.settled()
        await secondSetup.renderOnce()
        expect(secondSetup.captureCharFrame()).toContain("InOtherScene")

        // Empty portal switches to primary scene then back to second scene, then mounts child
        state.target = testSetup.renderer.root
        await testSetup.settled()
        state.target = secondSetup.renderer.root
        await testSetup.settled()
        state.showChild = true
        await testSetup.settled()
        await secondSetup.renderOnce()
        expect(secondSetup.captureCharFrame()).toContain("SwitchedSceneChild")
      } finally {
        if (!secondSetup.renderer.isDestroyed) {
          secondSetup.renderer.destroy()
        }
        await secondSetup.renderer.closed
      }
    })
  })
})
