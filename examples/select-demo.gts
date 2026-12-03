import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import type Owner from "@ember/owner"
import { registerDestructor } from "@ember/destroyable"
import { createCliRenderer, type KeyEvent, type SelectOption } from "@opentui/core"
import { B, Box, Br, createRoot, on, Select, Span, Text, useKeyboard, useRenderer } from "@opentui/ember"

interface StatusTextSignature {
  Args: {
    selectedOption: SelectOption | null
    selectedIndex: number
    isFocused: boolean
    showScrollIndicator: boolean
    showDescription: boolean
    wrapSelection: boolean
    lastActionText: string
    lastActionColor: string
  }
}

class StatusText extends Component<StatusTextSignature> {
  <template>
    <Text
      @id="status-display"
      @width={{80}}
      @height={{8}}
      @position="absolute"
      @left={{5}}
      @top={{24}}
      @zIndex={{50}}
    >
      {{#if @selectedOption}}
        <Span @fg="#00FF00">Selection: {{@selectedOption.name}} ({{@selectedOption.value}}) - Index: {{@selectedIndex}}</Span>
      {{else}}
        <Span @fg="#00FF00">No selection</Span>
      {{/if}}
      <Br />
      <Br />
      <Span @fg={{if @isFocused "#00FF00" "#FF0000"}}>Select element is {{if @isFocused "FOCUSED" "BLURRED"}}</Span>
      <Br />
      <Br />
      <Span @fg="#CCCCCC">Scroll indicator: {{if @showScrollIndicator "on" "off"}} | Description: {{if @showDescription "on" "off"}} | Wrap: {{if @wrapSelection "on" "off"}}</Span>
      <Br />
      <Br />
      <Span @fg={{@lastActionColor}}>{{@lastActionText}}</Span>
    </Text>
  </template>
}

export class App extends Component {
  @tracked selectedIndex = 0
  @tracked isSelectFocused = true
  @tracked showDescription = true
  @tracked showScrollIndicator = true
  @tracked wrapSelection = false
  @tracked lastActionText = "Welcome to SelectRenderable demo! Use the controls to test features."
  @tracked lastActionColor = "#FFCC00"

  readonly selectOptions: SelectOption[] = [
    { name: "Home", description: "Navigate to the home page", value: "home" },
    { name: "Profile", description: "View and edit your user profile", value: "profile" },
    { name: "Settings", description: "Configure application preferences", value: "settings" },
    { name: "Dashboard", description: "View analytics and key metrics", value: "dashboard" },
    { name: "Projects", description: "Manage your active projects", value: "projects" },
    { name: "Reports", description: "Generate and view detailed reports", value: "reports" },
    { name: "Users", description: "Manage user accounts and permissions", value: "users" },
    { name: "Analytics", description: "Deep dive into usage analytics", value: "analytics" },
    { name: "Tools", description: "Access various utility tools", value: "tools" },
    { name: "API Documentation", description: "Browse API endpoints and examples", value: "api" },
    { name: "Help Center", description: "Find answers to common questions", value: "help" },
    { name: "Support", description: "Contact our support team", value: "support" },
    { name: "Billing", description: "Manage your subscription and billing", value: "billing" },
    { name: "Integrations", description: "Connect with third-party services", value: "integrations" },
    { name: "Security", description: "Configure security settings", value: "security" },
    { name: "Notifications", description: "Manage your notification preferences", value: "notifications" },
    { name: "Backup", description: "Backup and restore your data", value: "backup" },
    { name: "Import/Export", description: "Import or export your data", value: "import-export" },
    { name: "Advanced Settings", description: "Configure advanced options", value: "advanced" },
    { name: "About", description: "Learn more about this application", value: "about" },
  ]

  readonly legendText = [
    {key: '↑/↓ or j/k', description: 'Navigate items'},
    {key: 'Shift+↑/↓ or Shift+j/k', description: 'Fast scroll'},
    {key: 'Enter', description: 'Enter: Select item'},
    {key: 'F', description: 'Toggle focus'},
    {key: 'D', description: 'Toggle descriptions'},
    {key: 'S', description: 'Toggle scroll indicator'},
    {key: 'W', description: 'Toggle wrap selection'},
  ];

  private resetTimer: ReturnType<typeof setTimeout> | undefined

  constructor(owner: Owner, args: Record<string, never>) {
    super(owner, args)
    useRenderer(this).setBackgroundColor("#001122")
    useKeyboard(this, this.handleKey)
    registerDestructor(this, () => {
      if (this.resetTimer !== undefined) {
        clearTimeout(this.resetTimer)
      }
    })
  }

  get selectedOption(): SelectOption | null {
    return this.selectOptions[this.selectedIndex] ?? null
  }

  handleSelectionChange = (index: number, option: SelectOption | null) => {
    this.selectedIndex = index
    this.lastActionText = `Navigation: Moved to "${option?.name ?? ""}"`
    this.lastActionColor = "#FFCC00"
  }

  handleItemSelected = (index: number, option: SelectOption | null) => {
    this.selectedIndex = index
    this.lastActionText = `*** ACTIVATED: ${option?.name ?? ""} (${option?.value ?? ""}) ***`
    this.lastActionColor = "#FF00FF"
    if (this.resetTimer !== undefined) {
      clearTimeout(this.resetTimer)
    }
    this.resetTimer = setTimeout(() => {
      this.resetTimer = undefined
      this.lastActionColor = "#FFCC00"
    }, 1000)
  }

  handleFocused = () => {
    this.isSelectFocused = true
  }

  handleBlurred = () => {
    this.isSelectFocused = false
  }

  handleKey = (key: KeyEvent) => {
    if (key.name === "f") {
      this.isSelectFocused = !this.isSelectFocused
      this.lastActionText = this.isSelectFocused
        ? "Select element focused"
        : "Focus removed from select element"
      this.lastActionColor = "#FFCC00"
    } else if (key.name === "d") {
      this.showDescription = !this.showDescription
      this.lastActionText = `Descriptions ${this.showDescription ? "enabled" : "disabled"}`
      this.lastActionColor = "#FFCC00"
    } else if (key.name === "s") {
      this.showScrollIndicator = !this.showScrollIndicator
      this.lastActionText = `Scroll indicator ${this.showScrollIndicator ? "enabled" : "disabled"}`
      this.lastActionColor = "#FFCC00"
    } else if (key.name === "w") {
      this.wrapSelection = !this.wrapSelection
      this.lastActionText = `Wrap selection ${this.wrapSelection ? "enabled" : "disabled"}`
      this.lastActionColor = "#FFCC00"
    }
  }

  <template>
    <Box @id="parent-container" @zIndex={{10}}>
      <Text
        @id="key-legend"
        @width={{40}}
        @height={{9}}
        @position="absolute"
        @left={{60}}
        @top={{3}}
        @zIndex={{50}}
        @fg="#AAAAAA"
      >
        <B @fg="#FFFFFF">Key Controls:</B>
        {{#each this.legendText as |legend|~}}
          <Br/>
          <Span @fg="#FFFFFF">{{legend.key}}</Span>: {{legend.description}}
        {{~/each}}
      </Text>
      <StatusText
        @selectedOption={{this.selectedOption}}
        @selectedIndex={{this.selectedIndex}}
        @isFocused={{this.isSelectFocused}}
        @showScrollIndicator={{this.showScrollIndicator}}
        @showDescription={{this.showDescription}}
        @wrapSelection={{this.wrapSelection}}
        @lastActionText={{this.lastActionText}}
        @lastActionColor={{this.lastActionColor}}
      />
    </Box>

    <Select
      @id="demo-select"
      @position="absolute"
      @left={{5}}
      @top={{2}}
      @width={{50}}
      @height={{20}}
      @options={{this.selectOptions}}
      @zIndex={{100}}
      @backgroundColor="#1e293b"
      @focusedBackgroundColor="#2d3748"
      @textColor="#e2e8f0"
      @focusedTextColor="#f7fafc"
      @selectedBackgroundColor="#3b82f6"
      @selectedTextColor="#ffffff"
      @descriptionColor="#94a3b8"
      @selectedDescriptionColor="#cbd5e1"
      @showDescription={{this.showDescription}}
      @showScrollIndicator={{this.showScrollIndicator}}
      @wrapSelection={{this.wrapSelection}}
      @fastScrollStep={{5}}
      @focused={{this.isSelectFocused}}
      {{on "change" this.handleSelectionChange}}
      {{on "select" this.handleItemSelected}}
      {{on "focused" this.handleFocused}}
      {{on "blurred" this.handleBlurred}}
    />
  </template>
}

if (import.meta.main) {
  const renderer = await createCliRenderer({
    exitOnCtrlC: true,
  })

  createRoot(renderer).render(App)
}
