import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import type { BoxRenderable } from "@opentui/core"
import { B, Box, Br, Span, Text, testRender } from "../index.js"

let testSetup: Awaited<ReturnType<typeof testRender>> | undefined

describe("Ember Renderer - Control Flow", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = undefined
    }
  })

  describe("{{#each}} loop", () => {
    it("renders items with index and handles additions and emptying", async () => {
      class ListState {
        @tracked items = ["First", "Second", "Third"]
      }
      const state = new ListState()

      class App extends Component {
        state = state
        formatIdx = (idx: number) => idx + 1

        <template>
          <Box @id="list-box" @flexDirection="column">
            {{#each this.state.items key="@identity" as |item index|}}
              <Text>{{this.formatIdx index}}. {{item}}</Text>
            {{/each}}
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 20, height: 10 })
      await testSetup.renderOnce()
      let frame = testSetup.captureCharFrame()
      expect(frame).toContain("1. First")
      expect(frame).toContain("2. Second")
      expect(frame).toContain("3. Third")

      const listBox = testSetup.renderer.root.getRenderable("list-box") as BoxRenderable
      expect(listBox.getChildren()).toHaveLength(3)

      state.items = ["First", "Second", "Third", "Fourth"]
      await testSetup.settled()
      await testSetup.renderOnce()
      expect(listBox.getChildren()).toHaveLength(4)
      expect(testSetup.captureCharFrame()).toContain("4. Fourth")

      state.items = []
      await testSetup.settled()
      await testSetup.renderOnce()
      expect(listBox.getChildren()).toHaveLength(0)
      expect(testSetup.captureCharFrame()).not.toContain("First")
    })

    it("preserves keyed renderable identity across reorder and reversal", async () => {
      class OrderState {
        @tracked items = [
          { id: "1", label: "One" },
          { id: "2", label: "Two" },
          { id: "3", label: "Three" },
          { id: "4", label: "Four" },
        ]
      }
      const state = new OrderState()

      class App extends Component {
        state = state

        <template>
          <Box @id="container" @flexDirection="column">
            {{#each this.state.items key="id" as |item|}}
              <Box @id="item-{{item.id}}" @height={{1}}>
                <Text>{{item.label}}</Text>
              </Box>
            {{/each}}
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 30, height: 15 })
      await testSetup.renderOnce()

      const container = testSetup.renderer.root.getRenderable("container") as BoxRenderable
      const initial1 = container.getRenderable("item-1")!
      const initial4 = container.getRenderable("item-4")!
      expect(container.getChildren().map((c) => c.id)).toEqual(["item-1", "item-2", "item-3", "item-4"])

      state.items = [...state.items].reverse()
      await testSetup.settled()
      await testSetup.renderOnce()

      expect(container.getChildren().map((c) => c.id)).toEqual(["item-4", "item-3", "item-2", "item-1"])
      expect(container.getRenderable("item-1")).toBe(initial1)
      expect(container.getRenderable("item-4")).toBe(initial4)
      expect(initial1.isDestroyed).toBe(false)
      expect(initial4.isDestroyed).toBe(false)

      state.items = [
        { id: "1", label: "One" },
        { id: "2", label: "Two" },
        { id: "5", label: "Five" },
      ]
      await testSetup.settled()
      await testSetup.renderOnce()

      expect(container.getChildren().map((c) => c.id)).toEqual(["item-1", "item-2", "item-5"])
      expect(initial4.isDestroyed).toBe(true)
    })

    it("handles nested {{#each}} lists", async () => {
      class NestedState {
        @tracked groups = [
          { id: "g1", title: "Group A", items: ["A1", "A2"] },
          { id: "g2", title: "Group B", items: ["B1"] },
        ]
      }
      const state = new NestedState()

      class App extends Component {
        state = state

        <template>
          <Box @flexDirection="column">
            {{#each this.state.groups key="id" as |group|}}
              <Box @flexDirection="column">
                <Text>{{group.title}}</Text>
                {{#each group.items key="@identity" as |entry|}}
                  <Text>- {{entry}}</Text>
                {{/each}}
              </Box>
            {{/each}}
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 25, height: 10 })
      await testSetup.renderOnce()
      let frame = testSetup.captureCharFrame()
      expect(frame).toContain("Group A")
      expect(frame).toContain("- A1")
      expect(frame).toContain("- A2")
      expect(frame).toContain("Group B")
      expect(frame).toContain("- B1")

      state.groups = [{ id: "g2", title: "Group B", items: ["B1", "B2"] }]
      await testSetup.settled()
      await testSetup.renderOnce()
      frame = testSetup.captureCharFrame()
      expect(frame).not.toContain("Group A")
      expect(frame).toContain("- B2")
    })
  })

  describe("{{#if}}, {{else}}, {{#unless}}, and {{#let}}", () => {
    it("toggles between {{#if}} and {{else}} branches and {{#unless}}", async () => {
      class ToggleState {
        @tracked showContent = true
        @tracked count = 5
      }
      const state = new ToggleState()

      class App extends Component {
        state = state
        get isHigh(): boolean {
          return this.state.count > 3
        }

        <template>
          <Box @flexDirection="column">
            {{#if this.state.showContent}}
              <Text>Main content</Text>
            {{else}}
              <Text>Fallback content</Text>
            {{/if}}
            {{#unless this.isHigh}}
              <Text>Count too low</Text>
            {{else}}
              <Text>Count is high: {{this.state.count}}</Text>
            {{/unless}}
            {{#let this.state.count as |current|}}
              <Text>Let: {{current}}</Text>
            {{/let}}
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 30, height: 8 })
      await testSetup.renderOnce()
      let frame = testSetup.captureCharFrame()
      expect(frame).toContain("Main content")
      expect(frame).not.toContain("Fallback content")
      expect(frame).toContain("Count is high: 5")
      expect(frame).toContain("Let: 5")

      state.showContent = false
      state.count = 2
      await testSetup.settled()
      await testSetup.renderOnce()
      frame = testSetup.captureCharFrame()
      expect(frame).toContain("Fallback content")
      expect(frame).not.toContain("Main content")
      expect(frame).toContain("Count too low")
      expect(frame).toContain("Let: 2")
    })

    it("inserts and removes multiple fragment children before static sibling in exact order", async () => {
      class FragmentState {
        @tracked show = true
      }
      const state = new FragmentState()

      class App extends Component {
        state = state

        <template>
          <Box @id="container" @flexDirection="column">
            <Box @id="top" />
            {{#if this.state.show}}
              <Box @id="fragment-alpha" />
              <Box @id="fragment-bravo" />
              <Box @id="fragment-charlie" />
            {{/if}}
            <Box @id="bottom" />
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 30, height: 12 })
      await testSetup.renderOnce()

      const container = testSetup.renderer.root.getRenderable("container") as BoxRenderable
      expect(container.getChildren().map((c) => c.id)).toEqual([
        "top",
        "fragment-alpha",
        "fragment-bravo",
        "fragment-charlie",
        "bottom",
      ])

      state.show = false
      await testSetup.settled()
      expect(container.getChildren().map((c) => c.id)).toEqual(["top", "bottom"])

      state.show = true
      await testSetup.settled()
      expect(container.getChildren().map((c) => c.id)).toEqual([
        "top",
        "fragment-alpha",
        "fragment-bravo",
        "fragment-charlie",
        "bottom",
      ])
    })
  })

  describe("Combined control flow inside Text, Span, and B", () => {
    it("handles {{#if}} and {{#each}} inside <Text>, <Span>, and <B>", async () => {
      class TextFlowState {
        @tracked showExtra = true
        @tracked tags = ["a", "b"]
      }
      const state = new TextFlowState()

      class App extends Component {
        state = state

        <template>
          <Box @flexDirection="column">
            <Text @wrapMode="none">Always visible{{#if this.state.showExtra}} - Conditional{{/if}}</Text>
            <Text>Base<Br /><Span @fg="red">{{#if this.state.showExtra}}extra styled{{/if}}</Span><Br /><B>{{#if this.state.showExtra}}extra bold{{/if}}</B></Text>
            <Text>Tags:{{#each this.state.tags key="@identity" as |tag|}} [{{tag}}]{{/each}}</Text>
          </Box>
        </template>
      }

      testSetup = await testRender(App, { width: 40, height: 8 })
      await testSetup.renderOnce()

      let frame = testSetup.captureCharFrame()
      expect(frame).toContain("Always visible - Conditional")
      expect(frame).toContain("extra styled")
      expect(frame).toContain("extra bold")
      expect(frame).toContain("Tags: [a] [b]")

      state.showExtra = false
      state.tags = ["x", "y", "z"]
      await testSetup.settled()
      await testSetup.renderOnce()

      frame = testSetup.captureCharFrame()
      expect(frame).toContain("Always visible")
      expect(frame).not.toContain(" - Conditional")
      expect(frame).not.toContain("extra styled")
      expect(frame).not.toContain("extra bold")
      expect(frame).toContain("Tags: [x] [y] [z]")
    })
  })
})
