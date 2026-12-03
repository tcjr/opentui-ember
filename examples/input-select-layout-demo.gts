import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import type Owner from "@ember/owner"
import { createCliRenderer, type KeyEvent, type SelectOption } from "@opentui/core"
import { Box, createRoot, Input, on, Select, Text, useKeyboard, useRenderer } from "@opentui/ember"

const colorOptions: SelectOption[] = [
  { name: "Red", description: "A warm primary color", value: "#ff0000" },
  { name: "Blue", description: "A cool primary color", value: "#0066ff" },
  { name: "Green", description: "A natural color", value: "#00aa00" },
  { name: "Purple", description: "A regal color", value: "#8a2be2" },
  { name: "Orange", description: "A vibrant color", value: "#ff8c00" },
  { name: "Teal", description: "A calming color", value: "#008080" },
]

const sizeOptions: SelectOption[] = [
  { name: "Small", description: "Compact size (8px)", value: 8 },
  { name: "Medium", description: "Standard size (12px)", value: 12 },
  { name: "Large", description: "Big size (16px)", value: 16 },
  { name: "Extra Large", description: "Huge size (20px)", value: 20 },
]

type FocusTarget = "color" | "size" | "input"
const focusOrder: FocusTarget[] = ["color", "size", "input"]

interface SelectPanelSignature {
  Args: {
    id: string
    title: string
    accentColor: string
    options: SelectOption[]
    focused: boolean
    onChange: (index: number) => void
  }
}

class SelectPanel extends Component<SelectPanelSignature> {
  handleChange = (index: number) => {
    this.args.onChange(index)
  }

  <template>
    <Box
      @id="{{@id}}-box"
      @zIndex={{0}}
      @width="auto"
      @height="auto"
      @minHeight={{8}}
      @borderStyle="single"
      @borderColor="#475569"
      @focusedBorderColor={{@accentColor}}
      @title={{@title}}
      @titleAlignment="center"
      @flexGrow={{1}}
      @flexShrink={{1}}
      @backgroundColor="transparent"
      @border={{true}}
    >
      <Select
        @id={{@id}}
        @zIndex={{1}}
        @width="auto"
        @height="auto"
        @minHeight={{6}}
        @options={{@options}}
        @backgroundColor="#1e293b"
        @focusedBackgroundColor="#2d3748"
        @textColor="#e2e8f0"
        @focusedTextColor="#f7fafc"
        @selectedBackgroundColor={{@accentColor}}
        @selectedTextColor="#ffffff"
        @descriptionColor="#94a3b8"
        @selectedDescriptionColor="#cbd5e1"
        @showScrollIndicator={{true}}
        @wrapSelection={{true}}
        @showDescription={{true}}
        @flexGrow={{1}}
        @flexShrink={{1}}
        @focused={{@focused}}
        {{on "change" this.handleChange}}
        {{on "select" this.handleChange}}
      />
    </Box>
  </template>
}

export class App extends Component {
  @tracked focusIndex = 0
  @tracked colorIndex = 0
  @tracked sizeIndex = 0
  @tracked inputValue = ""

  constructor(owner: Owner, args: Record<string, never>) {
    super(owner, args)
    useRenderer(this).setBackgroundColor("#001122")
    useKeyboard(this, this.handleKey)
  }

  get focused(): FocusTarget {
    return focusOrder[this.focusIndex]!
  }

  get colorFocused(): boolean {
    return this.focused === "color"
  }

  get sizeFocused(): boolean {
    return this.focused === "size"
  }

  get inputFocused(): boolean {
    return this.focused === "input"
  }

  get inputLabel(): string {
    const selectedColor = colorOptions[this.colorIndex]
    const selectedSize = sizeOptions[this.sizeIndex]

    let displayText = "Enter your text:"
    if (this.inputValue) {
      displayText += ` "${this.inputValue}"`
    }
    if (selectedColor) {
      displayText += ` in ${selectedColor.name}`
    }
    if (selectedSize) {
      displayText += ` (${selectedSize.name})`
    }
    return displayText
  }

  handleColorChange = (index: number) => {
    this.colorIndex = index
  }

  handleSizeChange = (index: number) => {
    this.sizeIndex = index
  }

  handleInput = (value: string) => {
    this.inputValue = value
  }

  handleKey = (key: KeyEvent) => {
    if (key.name !== "tab") return
    const count = focusOrder.length
    this.focusIndex = key.shift ? (this.focusIndex - 1 + count) % count : (this.focusIndex + 1) % count
  }

  <template>
    <Box
      @id="header-box"
      @zIndex={{0}}
      @width="auto"
      @height={{3}}
      @backgroundColor="#3b82f6"
      @borderStyle="single"
      @borderColor="#2563eb"
      @flexGrow={{0}}
      @flexShrink={{0}}
      @border={{true}}
    >
      <Text @id="header" @fg="#ffffff" @bg="transparent" @zIndex={{1}} @flexGrow={{1}} @flexShrink={{1}}>INPUT & SELECT LAYOUT DEMO</Text>
    </Box>

    <Box
      @id="select-container-box"
      @zIndex={{0}}
      @width="auto"
      @height="auto"
      @flexGrow={{1}}
      @flexShrink={{1}}
      @minHeight={{10}}
      @backgroundColor="#1e293b"
      @borderStyle="single"
      @borderColor="#475569"
      @border={{true}}
    >
      <Box
        @id="select-container"
        @zIndex={{1}}
        @width="auto"
        @height="auto"
        @flexDirection="row"
        @flexGrow={{1}}
        @flexShrink={{1}}
      >
        <SelectPanel
          @id="color-select"
          @title="Color Selection"
          @accentColor="#3b82f6"
          @options={{colorOptions}}
          @focused={{this.colorFocused}}
          @onChange={{this.handleColorChange}}
        />
        <SelectPanel
          @id="size-select"
          @title="Size Selection"
          @accentColor="#059669"
          @options={{sizeOptions}}
          @focused={{this.sizeFocused}}
          @onChange={{this.handleSizeChange}}
        />
      </Box>
    </Box>

    <Box
      @id="input-container-box"
      @zIndex={{0}}
      @width="auto"
      @height={{7}}
      @flexGrow={{0}}
      @flexShrink={{0}}
      @backgroundColor="#0f172a"
      @borderStyle="single"
      @borderColor="#334155"
      @border={{true}}
    >
      <Box
        @id="input-container"
        @zIndex={{1}}
        @width="auto"
        @height="auto"
        @flexDirection="column"
        @flexGrow={{1}}
        @flexShrink={{1}}
      >
        <Text @id="input-label" @fg="#f1f5f9" @bg="#0f172a" @zIndex={{0}} @flexGrow={{0}} @flexShrink={{0}}>{{this.inputLabel}}</Text>
        <Box
          @id="text-input-box"
          @zIndex={{0}}
          @width="auto"
          @height={{3}}
          @borderStyle="single"
          @borderColor="#475569"
          @focusedBorderColor="#eab308"
          @flexGrow={{0}}
          @flexShrink={{0}}
          @marginTop={{1}}
          @backgroundColor="transparent"
          @border={{true}}
        >
          <Input
            @id="text-input"
            @zIndex={{1}}
            @width="auto"
            @placeholder="Type something here..."
            @backgroundColor="#1e293b"
            @focusedBackgroundColor="#334155"
            @textColor="#f1f5f9"
            @focusedTextColor="#ffffff"
            @placeholderColor="#64748b"
            @cursorColor="#f1f5f9"
            @maxLength={{100}}
            @flexGrow={{1}}
            @flexShrink={{1}}
            @focused={{this.inputFocused}}
            {{on "input" this.handleInput}}
            {{on "change" this.handleInput}}
          />
        </Box>
      </Box>
    </Box>

    <Box
      @id="footer-box"
      @zIndex={{0}}
      @width="auto"
      @height={{3}}
      @backgroundColor="#1e40af"
      @borderStyle="single"
      @borderColor="#1d4ed8"
      @flexGrow={{0}}
      @flexShrink={{0}}
      @border={{true}}
    >
      <Text @id="footer" @fg="#dbeafe" @bg="transparent" @zIndex={{1}} @flexGrow={{1}} @flexShrink={{1}}>TAB: focus next | SHIFT+TAB: focus prev | ARROWS/JK: navigate</Text>
    </Box>
  </template>
}

if (import.meta.main) {
  const renderer = await createCliRenderer({
    exitOnCtrlC: true,
    targetFps: 30,
  })

  createRoot(renderer).render(App)
}
