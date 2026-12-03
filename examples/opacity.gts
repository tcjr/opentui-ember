import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import type Owner from "@ember/owner"
import { createCliRenderer } from "@opentui/core"
import { Box, createRoot, onAnimationTick, Text, useKeyboard, type AnimationTickHandle } from "@opentui/ember"

const BOX_COLORS = ["#e94560", "#0f3460", "#533483", "#16a085"] as const
const PHASE_OFFSETS = [0, 0.5, 1.0, 1.5] as const

interface DemoBox {
  id: number
  label: string
  left: number
  top: number
  backgroundColor: string
  opacity: number
  formattedOpacity: string
}

export class App extends Component {
  @tracked animating = false
  @tracked opacities: [number, number, number, number] = [1.0, 0.8, 0.5, 0.3]

  private phase = 0
  private animationTick: AnimationTickHandle

  constructor(owner: Owner, args: Record<string, never>) {
    super(owner, args)

    this.animationTick = onAnimationTick(this, undefined, (_deltaTime, tickCount) => {
      this.phase += 0.05 * tickCount
      this.applyPhaseOpacities()
    })

    useKeyboard(this, (key) => {
      if (key.name === "a" && !key.ctrl && !key.meta) {
        this.animating = !this.animating
        this.animationTick.setFps(this.animating ? 20 : undefined)
        if (this.animating) {
          this.applyPhaseOpacities()
        }
      } else if (key.name === "1" || key.name === "2" || key.name === "3" || key.name === "4") {
        this.toggleBoxOpacity(Number(key.name) - 1)
      }
    })
  }

  get animationLabel(): string {
    return this.animating ? "Stop" : "Animate"
  }

  get boxes(): DemoBox[] {
    return BOX_COLORS.map((backgroundColor, index) => {
      const opacity = this.opacities[index]!
      return {
        id: index,
        label: `Box ${index + 1}`,
        left: 10 + index * 8,
        top: 2 + index * 2,
        backgroundColor,
        opacity,
        formattedOpacity: opacity.toFixed(1),
      }
    })
  }

  private toggleBoxOpacity(index: number): void {
    const next: [number, number, number, number] = [...this.opacities]
    next[index] = next[index] === 1.0 ? 0.3 : 1.0
    this.opacities = next
  }

  private applyPhaseOpacities(): void {
    this.opacities = [
      0.3 + 0.7 * Math.abs(Math.sin(this.phase + PHASE_OFFSETS[0])),
      0.3 + 0.7 * Math.abs(Math.sin(this.phase + PHASE_OFFSETS[1])),
      0.3 + 0.7 * Math.abs(Math.sin(this.phase + PHASE_OFFSETS[2])),
      0.3 + 0.7 * Math.abs(Math.sin(this.phase + PHASE_OFFSETS[3])),
    ]
  }

  <template>
    <Box @flexDirection="column" @width="100%" @height="100%">
      {{! Header }}
      <Box
        @height={{3}}
        @backgroundColor="#16213e"
        @border={{true}}
        @borderStyle="single"
        @alignItems="center"
        @justifyContent="center"
      >
        <Text @fg="#e94560">OPACITY DEMO | 1-4: Toggle opacity | A: {{this.animationLabel}} | Ctrl+C: Exit</Text>
      </Box>

      {{! Main content }}
      <Box @flexGrow={{1}} @flexDirection="row" @padding={{2}}>
        {{! Overlapping boxes }}
        <Box @flexGrow={{1}} @position="relative">
          {{#each this.boxes key="id" as |box|}}
            <Box
              @position="absolute"
              @left={{box.left}}
              @top={{box.top}}
              @width={{20}}
              @height={{8}}
              @backgroundColor={{box.backgroundColor}}
              @opacity={{box.opacity}}
              @border={{true}}
              @borderStyle="double"
              @borderColor="#ffffff"
              @alignItems="center"
              @justifyContent="center"
              @flexDirection="column"
            >
              <Text @fg="#ffffff">{{box.label}}</Text>
              <Text @fg="#ffffff">Opacity: {{box.formattedOpacity}}</Text>
            </Box>
          {{/each}}
        </Box>

        {{! Nested opacity demo }}
        <Box
          @position="absolute"
          @right={{5}}
          @top={{5}}
          @width={{35}}
          @height={{10}}
          @backgroundColor="#e94560"
          @opacity={{0.7}}
          @border={{true}}
          @borderStyle="single"
          @padding={{1}}
          @flexDirection="column"
        >
          <Text @fg="#ffffff">Parent: 0.7 opacity</Text>
          <Box
            @backgroundColor="#0f3460"
            @opacity={{0.5}}
            @border={{true}}
            @flexGrow={{1}}
            @alignItems="center"
            @justifyContent="center"
            @flexDirection="column"
          >
            <Text @fg="#ffffff">Child: 0.5 opacity</Text>
            <Text @fg="#ffcc00">Effective: 0.35</Text>
          </Box>
        </Box>
      </Box>
    </Box>
  </template>
}

if (import.meta.main) {
  const renderer = await createCliRenderer()
  createRoot(renderer).render(App)
}
