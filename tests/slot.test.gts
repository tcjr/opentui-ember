import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import { registerDestructor } from "@ember/destroyable"
import { service } from "@ember/service"
import { precompileTemplate } from "@ember/template-compilation"
import { tracked } from "@glimmer/tracking"
import { type PluginErrorEvent, type SlotRegistry } from "@opentui/core"
import { createTestRenderer } from "@opentui/core/testing"
import {
  Box,
  Slot,
  Text,
  createEmberSlotRegistry,
  createRoot,
  createSlot,
  settled,
  type EmberPlugin,
  type EmberSlotNode,
} from "../index.js"

interface AppSlots {
  statusbar: { user: string }
  sidebar: { items: string[] }
}

const hostContext = {
  appName: "ember-slot-tests",
  version: "1.0.0",
}

let testSetup: Awaited<ReturnType<typeof createTestRenderer>> | undefined

async function setupSlotTest<T = Record<string, never>>(
  makeRoot: (registry: SlotRegistry<EmberSlotNode, AppSlots, typeof hostContext>) => {
    component: object
    args?: T
  },
  options: { width: number; height: number } = { width: 60, height: 8 },
) {
  const setup = await createTestRenderer(options)
  testSetup = setup
  const registry = createEmberSlotRegistry<AppSlots, typeof hostContext>(setup.renderer, hostContext)
  const root = createRoot(setup.renderer)
  const target = makeRoot(registry)
  root.render(target.component, target.args as Record<string, unknown> | undefined)
  await settled()
  await setup.renderOnce()
  return { setup, registry, root }
}

describe("Ember Slot System", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = undefined
    }
  })

  it("reuses one registry per renderer and rejects different context", async () => {
    const setup = await createTestRenderer({ width: 20, height: 4 })
    testSetup = setup

    const context = { appName: "ember-slot-tests", version: "1.0.0" }
    const first = createEmberSlotRegistry<AppSlots, typeof context>(setup.renderer, context)
    const second = createEmberSlotRegistry<AppSlots, typeof context>(setup.renderer, context)
    expect(first).toBe(second)

    expect(() => {
      createEmberSlotRegistry<AppSlots, typeof context>(setup.renderer, { appName: "other", version: "2.0.0" })
    }).toThrow("different context")
  })

  it("renders fallback content when no plugin matches", async () => {
    const { setup } = await setupSlotTest((registry) => {
      class App extends Component {
        registry = registry
        <template>
          <Slot @registry={{this.registry}} @name="statusbar" @user="sam">
            <Text>fallback-only</Text>
          </Slot>
        </template>
      }
      return { component: App }
    })

    expect(setup.captureCharFrame()).toContain("fallback-only")
  })

  it("appends plugin output after fallback content by default", async () => {
    const plugin: EmberPlugin<AppSlots, typeof hostContext> = {
      id: "append-plugin",
      slots: {
        statusbar(ctx, props) {
          return setComponentTemplate(
            precompileTemplate(`<Text>plugin:{{this.appName}}:{{this.user}}</Text>`, {
              strictMode: true,
              scope: () => ({ Text }),
            }),
            class extends Component {
              appName = ctx.appName
              user = props.user
            },
          )
        },
      },
    }

    const { setup } = await setupSlotTest((registry) => {
      registry.register(plugin)
      const BoundSlot = createSlot(registry)
      class App extends Component {
        <template>
          <Box @flexDirection="column">
            <BoundSlot @name="statusbar" @user="ava">
              <Text>base-content</Text>
            </BoundSlot>
          </Box>
        </template>
      }
      return { component: App }
    })

    const frame = setup.captureCharFrame()
    expect(frame).toContain("base-content")
    expect(frame).toContain("plugin:ember-slot-tests:ava")
  })

  it("replace mode hides fallback without mounting it, renders ordered plugins, and mounts winning plugin once", async () => {
    const fallbackLifecycle: string[] = []
    const pluginLifecycle: string[] = []

    class FallbackProbe extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        fallbackLifecycle.push("mount")
        registerDestructor(this, () => fallbackLifecycle.push("cleanup"))
      }
      <template>
        <Text>fallback-probe</Text>
      </template>
    }

    class EarlyPlugin extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        pluginLifecycle.push("early:mount")
      }
      <template>
        <Text>early-plugin</Text>
      </template>
    }

    class LatePlugin extends Component {
      <template>
        <Text>late-plugin</Text>
      </template>
    }

    const { setup } = await setupSlotTest((registry) => {
      registry.register({
        id: "late",
        order: 10,
        slots: { statusbar: () => LatePlugin },
      })
      registry.register({
        id: "early",
        order: 0,
        slots: { statusbar: () => EarlyPlugin },
      })

      const BoundSlot = createSlot(registry)
      class App extends Component {
        <template>
          <Box @flexDirection="column">
            <BoundSlot @name="statusbar" @user="lee" @mode="replace">
              <FallbackProbe />
            </BoundSlot>
          </Box>
        </template>
      }
      return { component: App }
    })

    const frame = setup.captureCharFrame()
    expect(frame).toContain("early-plugin")
    expect(frame).toContain("late-plugin")
    expect(frame).not.toContain("fallback-probe")
    expect(fallbackLifecycle).toEqual([])
    expect(pluginLifecycle).toEqual(["early:mount"])
  })

  it("single_winner mode renders only highest-priority plugin and falls back if it fails", async () => {
    const { setup } = await setupSlotTest((registry) => {
      registry.register({
        id: "late",
        order: 10,
        slots: {
          statusbar: () =>
            setComponentTemplate(
              precompileTemplate(`<Text>late-plugin</Text>`, { strictMode: true, scope: () => ({ Text }) }),
              class extends Component {},
            ),
        },
      })
      registry.register({
        id: "early",
        order: 0,
        slots: {
          statusbar: () =>
            setComponentTemplate(
              precompileTemplate(`<Text>early-plugin</Text>`, { strictMode: true, scope: () => ({ Text }) }),
              class extends Component {},
            ),
        },
      })

      const BoundSlot = createSlot(registry)
      class App extends Component {
        <template>
          <BoundSlot @name="statusbar" @user="lee" @mode="single_winner">
            <Text>single-fallback</Text>
          </BoundSlot>
        </template>
      }
      return { component: App }
    })

    let frame = setup.captureCharFrame()
    expect(frame).toContain("early-plugin")
    expect(frame).not.toContain("late-plugin")
    expect(frame).not.toContain("single-fallback")
    setup.renderer.destroy()
    await setup.renderer.closed

    const errors: string[] = []
    const { setup: setup2 } = await setupSlotTest((registry) => {
      registry.onPluginError((event) => {
        errors.push(`${event.pluginId}:${event.slot}:${event.phase}:${event.source}:${event.error.message}`)
      })
      registry.register({
        id: "broken-winner",
        order: 0,
        slots: {
          statusbar() {
            throw new Error("winner failed")
          },
        },
      })
      registry.register({
        id: "healthy-second",
        order: 10,
        slots: {
          statusbar: () =>
            setComponentTemplate(
              precompileTemplate(`<Text>healthy-second</Text>`, { strictMode: true, scope: () => ({ Text }) }),
              class extends Component {},
            ),
        },
      })

      const BoundSlot = createSlot(registry)
      class App extends Component {
        <template>
          <BoundSlot @name="statusbar" @user="lee" @mode="single_winner">
            <Text>single-fallback</Text>
          </BoundSlot>
        </template>
      }
      return { component: App }
    })

    frame = setup2.captureCharFrame()
    expect(frame).toContain("single-fallback")
    expect(frame).not.toContain("healthy-second")
    expect(errors).toEqual(["broken-winner:statusbar:render:ember:winner failed"])
  })

  it("reacts to register/unregister, updateOrder preserving identity, and dynamic @name switching", async () => {
    const mountLog: string[] = []

    class StatefulPlugin extends Component<{ Args: { pluginId: string } }> {
      createdBy: string
      constructor(owner: any, args: { pluginId: string }) {
        super(owner, args)
        this.createdBy = args.pluginId
        mountLog.push(`mount:${args.pluginId}`)
        registerDestructor(this, () => mountLog.push(`unmount:${this.createdBy}`))
      }
      <template>
        <Text>{{@pluginId}}:{{this.createdBy}}</Text>
      </template>
    }

    class NameState {
      @tracked slotName: keyof AppSlots = "statusbar"
    }
    const nameState = new NameState()

    const { setup, registry } = await setupSlotTest((slotRegistry) => {
      const BoundSlot = createSlot(slotRegistry)
      class App extends Component {
        nameState = nameState
        get isStatus() {
          return this.nameState.slotName === "statusbar"
        }

        <template>
          <Box @flexDirection="column">
            {{#if this.isStatus}}
              <BoundSlot @name="statusbar" @user="sam" @mode="replace">
                <Text>dynamic-fallback</Text>
              </BoundSlot>
            {{else}}
              <BoundSlot @name="sidebar" @items={{this.emptyItems}} @mode="replace">
                <Text>sidebar-fallback</Text>
              </BoundSlot>
            {{/if}}
          </Box>
        </template>
        emptyItems: string[] = []
      }
      return { component: App }
    })

    expect(setup.captureCharFrame()).toContain("dynamic-fallback")

    const alpha = setComponentTemplate(
      precompileTemplate(`<StatefulPlugin @pluginId="alpha" />`, { strictMode: true, scope: () => ({ StatefulPlugin }) }),
      class extends Component {},
    )
    const beta = setComponentTemplate(
      precompileTemplate(`<StatefulPlugin @pluginId="beta" />`, { strictMode: true, scope: () => ({ StatefulPlugin }) }),
      class extends Component {},
    )

    const offAlpha = registry.register({
      id: "alpha",
      order: 0,
      slots: { statusbar: () => alpha },
    })
    const offBeta = registry.register({
      id: "beta",
      order: 10,
      slots: { statusbar: () => beta },
    })
    await settled()
    await setup.renderOnce()

    let frame = setup.captureCharFrame()
    expect(frame).toContain("alpha:alpha")
    expect(frame).toContain("beta:beta")
    expect(mountLog).toEqual(["mount:alpha", "mount:beta"])

    registry.updateOrder("beta", -1)
    await settled()
    await setup.renderOnce()
    frame = setup.captureCharFrame()
    expect(frame).toContain("beta:beta")
    expect(frame).toContain("alpha:alpha")
    expect(mountLog).toEqual(["mount:alpha", "mount:beta"])

    offAlpha()
    offBeta()
    await settled()
    await setup.renderOnce()
    expect(setup.captureCharFrame()).toContain("dynamic-fallback")

    nameState.slotName = "sidebar"
    await settled()
    await setup.renderOnce()
    expect(setup.captureCharFrame()).toContain("sidebar-fallback")
  })

  it("renders pluginFailurePlaceholder on plugin error and exposes OpenTUIOwner services inside plugins", async () => {
    class FailurePlaceholder extends Component<{ Args: { failure: PluginErrorEvent } }> {
      <template>
        <Text>Placeholder:{{@failure.pluginId}}</Text>
      </template>
    }

    class ServiceReader extends Component {
      @service("opentui-renderer") rendererService!: { renderer: unknown }
      <template>
        <Text>HasRenderer:{{if this.rendererService.renderer "yes" "no"}}</Text>
      </template>
    }

    const { setup } = await setupSlotTest((registry) => {
      registry.register({
        id: "broken-plugin",
        slots: {
          statusbar() {
            throw new Error("boom")
          },
        },
      })
      registry.register({
        id: "service-plugin",
        slots: {
          sidebar: () => ServiceReader,
        },
      })

      const BoundSlot = createSlot(registry, {
        pluginFailurePlaceholder: () => FailurePlaceholder,
      })

      class App extends Component {
        emptyItems: string[] = []
        <template>
          <Box @flexDirection="column">
            <BoundSlot @name="statusbar" @user="sam" />
            <BoundSlot @name="sidebar" @items={{this.emptyItems}} />
          </Box>
        </template>
      }
      return { component: App }
    })

    const frame = setup.captureCharFrame()
    expect(frame).toContain("Placeholder:broken-plugin")
    expect(frame).toContain("HasRenderer:yes")
  })

  it("updates object, function, Symbol, and null-prototype slot props without cache collisions and resets single_winner state on @name switch", async () => {
    const symA = Symbol("alpha")
    const symB = Symbol("beta")
    const nullProtoA = Object.assign(Object.create(null), { title: "NullA" })
    const nullProtoB = Object.assign(Object.create(null), { title: "NullB" })

    interface RichSlots {
      primary: {
        meta: { label: string }
        format: (v: string) => string
        token: symbol
        bag: { title: string }
      }
      winA: { label: string }
      winB: { label: string }
    }

    class RichState {
      @tracked activeSlot: "winA" | "winB" = "winA"
      @tracked meta = { label: "M1" }
      @tracked format: (v: string) => string = (v) => `[${v}]`
      @tracked token: symbol = symA
      @tracked bag: { title: string } = nullProtoA
      @tracked winLabel = "Sec1"
    }
    const state = new RichState()

    const PrimaryPlugin = setComponentTemplate(
      precompileTemplate(
        `<Text>{{@meta.label}}:{{this.formatted}}:{{this.tokenDesc}}:{{@bag.title}}</Text>`,
        { strictMode: true, scope: () => ({ Text }) },
      ),
      class extends Component<{
        Args: { meta: { label: string }; format: (v: string) => string; token: symbol; bag: { title: string } }
      }> {
        get formatted() {
          return this.args.format("x")
        }
        get tokenDesc() {
          return this.args.token.description ?? ""
        }
      },
    )

    const SecondaryPlugin = setComponentTemplate(
      precompileTemplate(`<Text>Secondary:{{@label}}</Text>`, { strictMode: true, scope: () => ({ Text }) }),
      class extends Component<{ Args: { label: string } }> {},
    )

    const setup = await createTestRenderer({ width: 60, height: 6 })
    testSetup = setup
    const registry = createEmberSlotRegistry<RichSlots, typeof hostContext>(setup.renderer, hostContext)
    registry.register({
      id: "broken-winner",
      order: 0,
      slots: {
        winA() {
          throw new Error("winA failed")
        },
        winB: () => SecondaryPlugin,
      },
    })
    registry.register({
      id: "rich-plugin",
      order: 1,
      slots: {
        primary: () => PrimaryPlugin,
      },
    })

    class App extends Component {
      state = state
      registry = registry
      <template>
        <Box @flexDirection="column">
          <Slot @registry={{this.registry}} @name="primary" @meta={{this.state.meta}} @format={{this.state.format}} @token={{this.state.token}} @bag={{this.state.bag}} />
          <Slot @registry={{this.registry}} @name={{this.state.activeSlot}} @mode="single_winner" @label={{this.state.winLabel}}>
            <Text>SingleFallback</Text>
          </Slot>
        </Box>
      </template>
    }

    const root = createRoot(setup.renderer)
    root.render(App)
    await settled()
    await setup.renderOnce()

    let frame = setup.captureCharFrame()
    expect(frame).toContain("M1:[x]:alpha:NullA")
    // winA single_winner failed -> shows SingleFallback
    expect(frame).toContain("SingleFallback")

    state.meta = { label: "M2" }
    state.format = (v) => `<${v}>`
    state.token = symB
    state.bag = nullProtoB
    state.activeSlot = "winB"
    await settled()
    await setup.renderOnce()

    frame = setup.captureCharFrame()
    expect(frame).toContain("M2:<x>:beta:NullB")
    // Switching @name to secondary resets single_winner fallback state so SecondaryPlugin renders
    expect(frame).toContain("Secondary:Sec1")
    expect(frame).not.toContain("SingleFallback")
  })
})
