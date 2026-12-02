import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { hash } from "@ember/helper"
import type Owner from "@ember/owner"
import { bold, createCliRenderer, fg, italic, t, TextAttributes } from "@opentui/core"
import { Box, createRoot, Input, on, Text, useKeyboard, useRenderer } from "@opentui/ember"

export class App extends Component {
  @tracked username = ""
  @tracked password = ""
  @tracked focused: "username" | "password" = "username"
  @tracked status: "idle" | "invalid" | "success" = "idle"

  readonly titleAttributes = TextAttributes.BOLD | TextAttributes.ITALIC
  readonly styledText = t`${bold(italic(fg("cyan")(`Styled Text!`)))}`

  constructor(owner: Owner, args: Record<string, never>) {
    super(owner, args)
    const renderer = useRenderer(this)

    useKeyboard(this, (key) => {
      if (key.name === "tab") {
        this.focused = this.focused === "username" ? "password" : "username"
      }

      if (key.ctrl && key.name === "k") {
        renderer.toggleDebugOverlay()
        renderer.console.toggle()
      }
    })
  }

  get isUsernameFocused(): boolean {
    return this.focused === "username"
  }

  get isPasswordFocused(): boolean {
    return this.focused === "password"
  }

  get statusText(): string {
    return this.status.toUpperCase()
  }

  get statusColor(): string {
    if (this.status === "idle") return "#AAAAAA"
    if (this.status === "success") return "green"
    return "red"
  }

  handleUsernameChange = (value: string) => {
    this.username = value
  }

  handlePasswordChange = (value: string) => {
    this.password = value
  }

  handleSubmit = () => {
    if (this.username === "admin" && this.password === "secret") {
      this.status = "success"
    } else {
      this.status = "invalid"
    }
  }

  <template>
    <Box @style={{hash padding=2 flexDirection="column"}}>
      <Text @content="OpenTUI with Ember!" @style={{hash fg="#FFFF00" attributes=this.titleAttributes}} />
      <Text @content={{this.styledText}} />

      <Box @title="Username" @style={{hash border=true width=40 height=3 marginTop=1}}>
        <Input
          @placeholder="Enter your username..."
          @focused={{this.isUsernameFocused}}
          @style={{hash focusedBackgroundColor="#000000"}}
          {{on "input" this.handleUsernameChange}}
          {{on "submit" this.handleSubmit}}
        />
      </Box>

      <Box @title="Password" @style={{hash border=true width=40 height=3 marginTop=1 marginBottom=1}}>
        <Input
          @placeholder="Enter your password..."
          @focused={{this.isPasswordFocused}}
          @style={{hash focusedBackgroundColor="#000000"}}
          {{on "input" this.handlePasswordChange}}
          {{on "submit" this.handleSubmit}}
        />
      </Box>

      <Text @content={{this.statusText}} @style={{hash fg=this.statusColor}} />
    </Box>
  </template>
}

if (import.meta.main) {
  const renderer = await createCliRenderer()
  createRoot(renderer).render(App)
}
