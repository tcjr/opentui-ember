import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import {
  BoxRenderable,
  decodePasteBytes,
  type KeyEvent,
  type PasteEvent,
  type SelectOption,
  type TabSelectOption,
} from "@opentui/core"
import { createSpy } from "@opentui/core/testing"
import {
  B,
  Box,
  I,
  Input,
  Select,
  TabSelect,
  Text,
  Textarea,
  U,
  on,
  onBlur,
  onFocus,
  onKey,
  onResize,
  ref,
  testRender,
  useKeyHandler,
  useKeyboard,
  usePaste,
} from "../index.js"

let testSetup: Awaited<ReturnType<typeof testRender>> | undefined

describe("Ember Renderer - Events, Input, Focus, Paste, and Modifiers", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = undefined
    }
  })

  it("handles Input onInput and onSubmit events", async () => {
    const onInputSpy = createSpy()
    const onSubmitSpy = createSpy()

    class InputState {
      @tracked value = ""
    }
    const state = new InputState()

    class App extends Component {
      state = state
      handleInput = (val: string) => {
        onInputSpy(val)
        this.state.value = val
      }
      handleSubmit = (val: string) => {
        onSubmitSpy(val)
      }

      <template>
        <Box @flexDirection="column">
          <Input @focused={{true}} @onInput={{this.handleInput}} @onSubmit={{this.handleSubmit}} />
          <Text>Value: {{this.state.value}}</Text>
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 25, height: 5 })
    await testSetup.mockInput.typeText("hello")
    await testSetup.settled()
    await testSetup.renderOnce()

    expect(onInputSpy.callCount()).toBe(5)
    expect(onInputSpy.calls[0]?.[0]).toBe("h")
    expect(onInputSpy.calls[4]?.[0]).toBe("hello")
    expect(state.value).toBe("hello")
    expect(testSetup.captureCharFrame()).toContain("Value: hello")

    testSetup.mockInput.pressEnter()
    expect(onSubmitSpy.callCount()).toBe(1)
    expect(onSubmitSpy.calls[0]?.[0]).toBe("hello")
  })

  it("handles Select onChange and onSelect events with keyboard navigation", async () => {
    const onChangeSpy = createSpy()
    const onSelectSpy = createSpy()

    class SelectState {
      @tracked selectedIndex = 0
    }
    const state = new SelectState()

    const options: SelectOption[] = [
      { name: "Option 1", value: 1, description: "First option" },
      { name: "Option 2", value: 2, description: "Second option" },
      { name: "Option 3", value: 3, description: "Third option" },
    ]

    class App extends Component {
      state = state
      options = options
      handleChange = (index: number, option: SelectOption | null) => {
        onChangeSpy(index, option)
        this.state.selectedIndex = index
      }
      handleSelect = (index: number, option: SelectOption | null) => {
        onSelectSpy(index, option)
      }

      <template>
        <Box @flexDirection="column">
          <Select
            @focused={{true}}
            @options={{this.options}}
            @onChange={{this.handleChange}}
            @onSelect={{this.handleSelect}}
          />
          <Text>Selected: {{this.state.selectedIndex}}</Text>
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 30, height: 10 })
    testSetup.mockInput.pressArrow("down")
    await testSetup.settled()
    await testSetup.renderOnce()

    expect(onChangeSpy.callCount()).toBe(1)
    expect(onChangeSpy.calls[0]?.[0]).toBe(1)
    expect(onChangeSpy.calls[0]?.[1]).toEqual(options[1])
    expect(state.selectedIndex).toBe(1)
    expect(testSetup.captureCharFrame()).toContain("Selected: 1")

    testSetup.mockInput.pressEnter()
    expect(onSelectSpy.callCount()).toBe(1)
    expect(onSelectSpy.calls[0]?.[0]).toBe(1)
  })

  it("handles TabSelect onSelect and onChange events", async () => {
    const onSelectSpy = createSpy()

    class TabState {
      @tracked activeTab = 0
    }
    const state = new TabState()

    const tabs: TabSelectOption[] = [
      { name: "Tab 1", value: 0, description: "" },
      { name: "Tab 2", value: 1, description: "" },
      { name: "Tab 3", value: 2, description: "" },
    ]

    class App extends Component {
      state = state
      tabs = tabs
      handleSelect = (index: number) => {
        onSelectSpy(index)
        this.state.activeTab = index
      }

      <template>
        <Box @flexDirection="column">
          <TabSelect @focused={{true}} @options={{this.tabs}} @onSelect={{this.handleSelect}} />
          <Text>Active tab: {{this.state.activeTab}}</Text>
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 40, height: 8 })
    testSetup.mockInput.pressArrow("right")
    testSetup.mockInput.pressArrow("right")
    testSetup.mockInput.pressEnter()
    await testSetup.settled()
    await testSetup.renderOnce()

    expect(onSelectSpy.callCount()).toBe(1)
    expect(onSelectSpy.calls[0]?.[0]).toBe(2)
    expect(state.activeTab).toBe(2)
    expect(testSetup.captureCharFrame()).toContain("Active tab: 2")
  })

  it("manages controlled @focused switching between Inputs", async () => {
    const input1Spy = createSpy()
    const input2Spy = createSpy()

    class FocusState {
      @tracked input1Focused = true
      @tracked input2Focused = false
    }
    const state = new FocusState()

    class App extends Component {
      state = state

      <template>
        <Box @flexDirection="column">
          <Input @focused={{this.state.input1Focused}} @onInput={{input1Spy}} />
          <Input @focused={{this.state.input2Focused}} @onInput={{input2Spy}} />
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 30, height: 8 })
    await testSetup.mockInput.typeText("first")
    expect(input1Spy.callCount()).toBe(5)
    expect(input2Spy.callCount()).toBe(0)

    state.input1Focused = false
    state.input2Focused = true
    await testSetup.settled()

    input1Spy.reset()
    input2Spy.reset()

    await testSetup.mockInput.typeText("second")
    expect(input1Spy.callCount()).toBe(0)
    expect(input2Spy.callCount()).toBe(6)
  })

  it("handles usePaste, onFocus/onBlur, and useKeyboard (including release & useKeyHandler)", async () => {
    const pasteSpy = createSpy()
    const focusSpy = createSpy()
    const blurSpy = createSpy()
    const keyEvents: Array<{ name: string; eventType: string }> = []
    const aliasEvents: string[] = []

    class HookState {
      @tracked pastedText = ""
      @tracked status = "idle"
    }
    const state = new HookState()

    class App extends Component {
      state = state

      constructor(owner: any, args: any) {
        super(owner, args)

        usePaste(this, (event: PasteEvent) => {
          const text = decodePasteBytes(event.bytes)
          pasteSpy(text)
          this.state.pastedText = text
        })

        onFocus(this, () => {
          focusSpy()
          this.state.status = "focused"
        })

        onBlur(this, () => {
          blurSpy()
          this.state.status = "blurred"
        })

        useKeyboard(
          this,
          (key: KeyEvent) => {
            keyEvents.push({ name: key.name, eventType: key.eventType })
          },
          { release: true },
        )

        useKeyHandler(this, (key: KeyEvent) => {
          aliasEvents.push(key.name)
        })
      }

      <template>
        <Box @flexDirection="column">
          <Text>Pasted: {{this.state.pastedText}}</Text>
          <Text>Status: {{this.state.status}}</Text>
          <Text><B>Bold</B> <I>Italic</I> <U>Under</U></Text>
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 40, height: 6 })
    await testSetup.mockInput.pasteBracketedText("pasted content")
    await testSetup.settled()
    await testSetup.renderOnce()

    expect(pasteSpy.callCount()).toBe(1)
    expect(pasteSpy.calls[0]?.[0]).toBe("pasted content")
    expect(testSetup.captureCharFrame()).toContain("Pasted: pasted content")

    testSetup.renderer.stdin.emit("data", Buffer.from("\x1b[I"))
    await new Promise((resolve) => setTimeout(resolve, 10))
    await testSetup.settled()
    expect(focusSpy.callCount()).toBe(1)
    expect(blurSpy.callCount()).toBe(0)
    expect(state.status).toBe("focused")

    testSetup.renderer.stdin.emit("data", Buffer.from("\x1b[O"))
    await new Promise((resolve) => setTimeout(resolve, 10))
    await testSetup.settled()
    expect(blurSpy.callCount()).toBe(1)
    expect(state.status).toBe("blurred")

    testSetup.mockInput.pressKey("a")
    testSetup.renderer.keyInput.emit("keyrelease", { name: "a", eventType: "release" } as unknown as KeyEvent)
    expect(keyEvents).toEqual([
      { name: "a", eventType: "press" },
      { name: "a", eventType: "release" },
    ])
    expect(aliasEvents).toEqual(["a"])
  })

  it("handles global preventDefault for keyboard, paste, select, and textarea onSubmit", async () => {
    const inputSpy = createSpy()
    const globalHandlerSpy = createSpy()
    const selectChangeSpy = createSpy()
    const textareaSubmitSpy = createSpy()
    const globalReturnSpy = createSpy()

    class GlobalReturnBlocker extends Component {
      constructor(owner: any, args: any) {
        super(owner, args)
        useKeyboard(this, (event) => {
          if (event.name === "return") {
            globalReturnSpy()
            event.preventDefault()
          }
        })
      }

      <template></template>
    }

    class PreventState {
      @tracked selectedIndex = 0
      @tracked pastedText = ""
      @tracked blockReturn = false
    }
    const state = new PreventState()

    class App extends Component {
      state = state
      selectOptions: SelectOption[] = [
        { name: "Option 1", value: 1, description: "First" },
        { name: "Option 2", value: 2, description: "Second" },
        { name: "Option 3", value: 3, description: "Third" },
      ]

      handleSelectChange = (idx: number) => {
        selectChangeSpy(idx)
        this.state.selectedIndex = idx
      }

      handleInputPaste = (event: PasteEvent) => {
        this.state.pastedText = decodePasteBytes(event.bytes)
      }

      handleTextareaSubmit = () => {
        textareaSubmitSpy()
      }

      <template>
        <Box @flexDirection="column">
          <Input @focused={{true}} @onInput={{inputSpy}} @onPaste={{this.handleInputPaste}} />
          <Select
            @focused={{false}}
            @wrapSelection={{true}}
            @options={{this.selectOptions}}
            @onChange={{this.handleSelectChange}}
          />
          {{#if this.state.blockReturn}}
            <GlobalReturnBlocker />
          {{/if}}
          <Textarea @focused={{false}} @initialValue="test content" @onSubmit={{this.handleTextareaSubmit}} />
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 30, height: 10 })

    testSetup.renderer.keyInput.on("keypress", (event) => {
      globalHandlerSpy(event.name)
      if (event.name === "a") {
        event.preventDefault()
      }
    })

    testSetup.renderer.keyInput.on("paste", (event: PasteEvent) => {
      const text = decodePasteBytes(event.bytes)
      if (text.includes("forbidden")) {
        event.preventDefault()
      }
    })

    await testSetup.mockInput.typeText("abc")
    expect(globalHandlerSpy.callCount()).toBe(3)
    expect(inputSpy.callCount()).toBe(2)
    expect(inputSpy.calls[0]?.[0]).toBe("b")
    expect(inputSpy.calls[1]?.[0]).toBe("bc")

    await testSetup.mockInput.pasteBracketedText("allowed")
    expect(state.pastedText).toBe("allowed")
    await testSetup.mockInput.pasteBracketedText("forbidden")
    expect(state.pastedText).toBe("allowed")

    // Test Textarea submit & preventDefault via useKeyboard
    const children = testSetup.renderer.root.getChildren()[0]!.getChildren()
    const inputRenderable = children[0]!
    const textareaRenderable = children[2]!
    inputRenderable.blur()
    textareaRenderable.focus()

    testSetup.mockInput.pressKey("RETURN", { meta: true })
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(textareaSubmitSpy.callCount()).toBe(1)

    state.blockReturn = true
    await testSetup.settled()
    testSetup.mockInput.pressEnter()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(globalReturnSpy.callCount()).toBe(1)
    expect(textareaSubmitSpy.callCount()).toBe(1)
  })

  it("supports {{onKey}}, {{ref}}, {{onResize}}, and {{on}} modifiers on elements and components", async () => {
    const allKeys: string[] = []
    const onlyX: string[] = []
    const resizes: Array<{ scope: string; width: number; height: number }> = []
    const customEvents: unknown[] = []
    const inputValues: string[] = []
    const enteredValues: string[] = []
    let capturedBox: BoxRenderable | undefined

    class App extends Component {
      captureBox = (el: BoxRenderable) => {
        capturedBox = el
      }
      onAnyKey = (key: KeyEvent) => {
        allKeys.push(`${key.name}:${key.eventType}`)
      }
      onXKey = (key: KeyEvent) => {
        onlyX.push(key.name)
      }
      onRendererResize = (w: number, h: number) => {
        resizes.push({ scope: "renderer", width: w, height: h })
      }
      onBoxResize = (w: number, h: number) => {
        resizes.push({ scope: "element", width: w, height: h })
      }
      onCustom = (payload: unknown) => {
        customEvents.push(payload)
      }
      onInputValue = (value: string) => {
        inputValues.push(value)
      }
      onEnterValue = (value: string) => {
        enteredValues.push(value)
      }

      <template>
        <Box
          @id="mod-box"
          @width="100%"
          @height="100%"
          {{ref this.captureBox}}
          {{onKey this.onAnyKey}}
          {{onKey "x" this.onXKey release=true}}
          {{onResize this.onRendererResize}}
          {{onResize this.onBoxResize scope="element"}}
          {{on "custom-evt" this.onCustom}}
        >
          <Text>Modifiers</Text>
          <Input @focused={{true}} {{on "input" this.onInputValue}} {{on "enter" this.onEnterValue once=true}} />
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 20, height: 5 })
    await testSetup.renderOnce()

    expect(capturedBox).toBeInstanceOf(BoxRenderable)
    testSetup.mockInput.pressKey("a")
    testSetup.mockInput.pressKey("x")
    testSetup.renderer.keyInput.emit("keyrelease", { name: "x", eventType: "release" } as unknown as KeyEvent)
    expect(allKeys).toEqual(["a:press", "x:press"])
    expect(onlyX).toEqual(["x", "x"])
    expect(inputValues).toEqual(["a", "ax"])

    testSetup.mockInput.pressEnter()
    testSetup.mockInput.pressEnter()
    expect(enteredValues).toEqual(["ax"])

    capturedBox!.emit("custom-evt", { ok: true })
    expect(customEvents).toEqual([{ ok: true }])

    testSetup.resize(30, 8)
    await testSetup.renderOnce()
    expect(resizes.some((r) => r.scope === "renderer" && r.width === 30 && r.height === 8)).toBe(true)
    expect(resizes.some((r) => r.scope === "element" && r.width === 30 && r.height === 8)).toBe(true)
  })

  it("attaches {{onKey}} when callback updates from undefined to a handler", async () => {
    const received: string[] = []

    class KeyModState {
      @tracked handler: ((key: KeyEvent) => void) | undefined = undefined
    }
    const state = new KeyModState()

    class App extends Component {
      state = state
      get maybeHandler(): (key: KeyEvent) => void {
        return this.state.handler as unknown as (key: KeyEvent) => void
      }

      <template>
        <Box {{onKey this.maybeHandler}}>
          <Text>Late onKey</Text>
        </Box>
      </template>
    }

    testSetup = await testRender(App, { width: 20, height: 4 })
    testSetup.mockInput.pressKey("a")
    expect(received).toEqual([])

    state.handler = (key) => {
      received.push(key.name)
    }
    await testSetup.settled()
    testSetup.mockInput.pressKey("b")
    expect(received).toEqual(["b"])
  })
})
