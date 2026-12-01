import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import { registerDestructor } from "@ember/destroyable"
import { precompileTemplate } from "@ember/template-compilation"
import { tracked } from "@glimmer/tracking"
import { SlotTree, type SlotClaim } from "@opentui/core"
import { createTestRenderer } from "@opentui/core/testing"
import {
  Box,
  Span,
  Text,
  createRoot,
  createTreeSlot,
  settled,
  type EmberTreeSlotNode,
} from "../index.js"

type Slots = { footer: { user: string }; "footer.status": Record<string, never>; other: Record<string, never> }

let setup: Awaited<ReturnType<typeof createTestRenderer>> | undefined

async function mount(component: object) {
  setup = await createTestRenderer({ width: 60, height: 4 })
  const root = createRoot(setup.renderer)
  root.render(component)
  await settled()
  await setup.renderOnce()
  return () => setup!.captureCharFrame().split("\n")[0]!.trim()
}

describe("Ember TreeSlot System", () => {
  afterEach(async () => {
    if (setup) {
      if (!setup.renderer.isDestroyed) {
        setup.renderer.destroy()
      }
      await setup.renderer.closed
      setup = undefined
    }
  })

  it("renders placements around children, mounts each claim once, and checks containment", async () => {
    const tree = new SlotTree<EmberTreeSlotNode, Slots>()
    const TreeSlot = createTreeSlot(tree)

    class UserState {
      @tracked user = "ava"
    }
    const state = new UserState()
    const mounts: string[] = []

    class Chip extends Component<{ Args: { label: string } }> {
      label: string
      constructor(owner: any, args: { label: string }) {
        super(owner, args)
        this.label = args.label
        mounts.push(`+${this.label}`)
        registerDestructor(this, () => mounts.push(`-${this.label}`))
      }
      <template>
        <Text>{{@label}}</Text>
      </template>
    }

    const mkChip = (label: string) =>
      setComponentTemplate(
        precompileTemplate(`<Chip @label={{this.label}} />`, { strictMode: true, scope: () => ({ Chip }) }),
        class extends Component {
          label = label
        },
      )

    const UserChip = setComponentTemplate(
      precompileTemplate(`<Text>[{{@user}}]</Text>`, { strictMode: true, scope: () => ({ Text }) }),
      class extends Component<{ Args: { user: string } }> {},
    )

    const ReplaceChip = setComponentTemplate(
      precompileTemplate(`<Text>(mine)</Text>`, { strictMode: true, scope: () => ({ Text }) }),
      class extends Component {},
    )

    const beforeChip = mkChip("[before]")
    const afterChip = mkChip("[after]")
    const a = tree.owner("a")
    a.claim({ after: "footer.status", render: () => afterChip })
    a.claim({ append: "footer", render: () => UserChip })
    tree.owner("b").claim({ before: "footer.status", render: () => beforeChip })

    class App extends Component {
      state = state
      get footerInput() {
        return { user: this.state.user }
      }
      <template>
        <Box @flexDirection="row">
          <TreeSlot @path="footer" @input={{this.footerInput}}>
            <TreeSlot @path="footer.status">
              <Text>status</Text>
            </TreeSlot>
          </TreeSlot>
        </Box>
      </template>
    }

    const frame = await mount(App)
    expect(frame()).toBe("[before]status[after][ava]")

    state.user = "kai"
    const b = tree.owner("b")
    b.reset()
    b.claim({ replace: "footer.status", render: () => ReplaceChip })
    await settled()
    await setup!.renderOnce()
    expect(frame()).toBe("(mine)[after][kai]")
    expect(mounts).toEqual(["+[before]", "+[after]", "-[before]"])

    class InvalidContainment extends Component {
      xInput = { user: "x" }
      <template>
        <TreeSlot @path="footer" @input={{this.xInput}}>
          <TreeSlot @path="other" />
        </TreeSlot>
      </template>
    }

    expect(() => createRoot(setup!.renderer).render(InvalidContainment)).toThrow(
      'Slot "other" is mounted inside "footer"',
    )
  })

  it("mounts a claim once when another claim mounts its target slot, and releases all on unmount", async () => {
    const tree = new SlotTree<EmberTreeSlotNode, Slots>()
    const TreeSlot = createTreeSlot(tree)
    const mounts: string[] = []

    class ExtChip extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        mounts.push("+ext")
        registerDestructor(this, () => mounts.push("-ext"))
      }
      <template>
        <Text>ext</Text>
      </template>
    }

    const HostSlot = setComponentTemplate(
      precompileTemplate(`<TreeSlot @path="footer.status" />`, { strictMode: true, scope: () => ({ TreeSlot }) }),
      class extends Component {},
    )

    tree.owner("host").claim({ append: "footer", render: () => HostSlot })
    tree.owner("ext").claim({ append: "footer.status", render: () => ExtChip })

    class ShowState {
      @tracked shown = true
    }
    const showState = new ShowState()

    class App extends Component {
      state = showState
      footerInput = { user: "ava" }
      <template>
        <Box @flexDirection="row">
          {{#if this.state.shown}}
            <TreeSlot @path="footer" @input={{this.footerInput}} />
          {{/if}}
        </Box>
      </template>
    }

    const frame = await mount(App)
    expect([frame(), mounts]).toEqual(["ext", ["+ext"]])

    showState.shown = false
    await settled()
    expect([mounts, tree.resolution().placed.size]).toEqual([["+ext", "-ext"], 0])
  })

  it("checks a slot that a replace claim mounts against the replaced slot", async () => {
    const errors: string[] = []
    const tree = new SlotTree<EmberTreeSlotNode, Slots>({
      onError: (event) => errors.push(event.error.message),
    })
    const TreeSlot = createTreeSlot(tree)

    const Escaped = setComponentTemplate(
      precompileTemplate(`<TreeSlot @path="other"><Text>escaped</Text></TreeSlot>`, {
        strictMode: true,
        scope: () => ({ TreeSlot, Text }),
      }),
      class extends Component {},
    )

    tree.owner("x").claim({ replace: "footer", render: () => Escaped })

    class App extends Component {
      footerInput = { user: "ava" }
      <template>
        <TreeSlot @path="footer" @input={{this.footerInput}} />
      </template>
    }

    const frame = await mount(App)
    expect([frame(), errors]).toEqual(["", ['Slot "other" is mounted inside "footer" but its path does not extend it']])
  })

  it("isolates invalid claim outputs and component errors with placeholder", async () => {
    const errors: string[] = []
    const tree = new SlotTree<EmberTreeSlotNode, Slots>({
      onError: (event) => errors.push(`${event.owner} ${event.path}: ${event.error.message}`),
    })

    const TreeSlot = createTreeSlot(tree, {
      placeholder: (failure) => {
        failure.claim satisfies SlotClaim<EmberTreeSlotNode, Slots>
        return setComponentTemplate(
          precompileTemplate(`<Text>({{this.owner}})</Text>`, { strictMode: true, scope: () => ({ Text }) }),
          class extends Component {
            owner = failure.owner
          },
        )
      },
    })

    class UserState {
      @tracked user = "ava"
    }
    const state = new UserState()

    const OkText = setComponentTemplate(
      precompileTemplate(`<Text>{{@user}}</Text>`, { strictMode: true, scope: () => ({ Text }) }),
      class extends Component<{ Args: { user: string } }> {},
    )

    let okRenderCalls = 0
    // Bare string returned from claim
    tree.owner("bare").claim({ append: "footer", render: () => "👋".repeat(41) as unknown as EmberTreeSlotNode })
    // <Span> mounted outside <Text> fails in SubRootMount and triggers placeholder
    const OrphanSpan = setComponentTemplate(
      precompileTemplate(`<Span>hi</Span>`, { strictMode: true, scope: () => ({ Span }) }),
      class extends Component {},
    )
    tree.owner("span").claim({ append: "footer", render: () => OrphanSpan })
    tree.owner("ok").claim({
      append: "footer",
      render: () => {
        okRenderCalls += 1
        return OkText
      },
    })

    class App extends Component {
      state = state
      get footerInput() {
        return { user: this.state.user }
      }
      <template>
        <Box @flexDirection="row">
          <TreeSlot @path="footer" @input={{this.footerInput}} />
        </Box>
      </template>
    }

    const frame = await mount(App)
    expect(frame()).toBe("(bare)(span)ava")
    expect(okRenderCalls).toBe(1)

    state.user = "kai"
    await settled()
    await setup!.renderOnce()
    expect(frame()).toBe("(bare)(span)kai")
    expect(okRenderCalls).toBe(1)
    expect(errors).toEqual([
      `bare footer: A slot claim rendered bare text "${"👋".repeat(40)}…"; wrap it in <Text>`,
      "span footer: Text must be created inside of a <Text> / <text> component: <opentui-span>",
    ])
  })
})
