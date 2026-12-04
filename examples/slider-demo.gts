import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { createCliRenderer, type KeyEvent } from "@opentui/core"
import {
  AnimationTick,
  B,
  Box,
  Br,
  createRoot,
  on,
  onKey,
  Slider,
  Span,
  Text,
  type BoxProps,
} from "@opentui/ember"
import DemoKeys from "./lib/demo-keys.gts"

const MUTED = "#565f89"

/** One slider's configuration plus its live, tracked value. */
class SliderModel {
  @tracked value: number

  constructor(
    readonly key: number,
    readonly label: string,
    readonly description: string,
    readonly color: string,
    readonly logChanges: boolean,
    readonly options: {
      orientation: "horizontal" | "vertical"
      width?: BoxProps["width"]
      height?: BoxProps["height"]
      min: number
      max: number
      viewPortSize: number
      initial: number
      decimals?: number
      containerWidth?: number
    },
  ) {
    this.value = options.initial
  }

  get formattedValue(): string {
    return this.value.toFixed(this.options.decimals ?? 1)
  }

  reset(): void {
    this.value = this.options.initial
  }

  // `on "change"` passes `{ value }`; dragging the slider writes back into tracked state.
  handleChange = ({ value }: { value: number }): void => {
    this.value = value
    if (this.logChanges) {
      console.log(`handleChange setting value of slider "${this.label}" (id:${this.key}) to ${this.value}`);
    }
  }
}

export class App extends Component {
  readonly h1 = new SliderModel(1, "H1", "- 1h×100w (0-50)", "#e0af68", true, {
    orientation: "horizontal",
    width: "100%",
    height: 1,
    min: 0,
    max: 50,
    viewPortSize: 1,
    initial: 25,
  })
  readonly h2 = new SliderModel(2, "H2", "- 5h×100w (0-200)", "#bb9af7", true, {
    orientation: "horizontal",
    width: "100%",
    height: 5,
    min: 0,
    max: 200,
    viewPortSize: 50,
    initial: 100,
  })
  readonly h3 = new SliderModel(3, "H3", "- 1h×80w (animated, sub-cell rendering)", "#FF6B6B", false, {
    orientation: "horizontal",
    height: 1,
    min: 0,
    max: 50,
    viewPortSize: 0.1, // Fine step size for smooth animation
    initial: 25,
    decimals: 2,
  })
  readonly v1 = new SliderModel(4, "V1", "1w", "#f7768e", true, {
    orientation: "vertical",
    width: 1,
    height: "100%",
    min: -10,
    max: 10,
    viewPortSize: 1,
    initial: 0,
    containerWidth: 8,
  })
  readonly v2 = new SliderModel(5, "V2", "3w", "#ff9e64", true, {
    orientation: "vertical",
    width: 3,
    height: "100%",
    min: -50,
    max: 50,
    viewPortSize: 5,
    initial: 0,
    containerWidth: 10,
  })
  readonly v3 = new SliderModel(6, "V3", "5w", "#73daca", true, {
    orientation: "vertical",
    width: 5,
    height: "100%",
    min: 0,
    max: 100,
    viewPortSize: 10,
    initial: 50,
    containerWidth: 12,
  })
  readonly vA = new SliderModel(7, "VA", "2w", "#FF6B6B", false, {
    orientation: "vertical",
    width: 2,
    height: 10,
    min: 0,
    max: 100,
    viewPortSize: 0.2, // Fine step size for smooth animation
    initial: 50,
    decimals: 2,
    containerWidth: 10,
  })

  readonly horizontalSliders = [this.h1, this.h2, this.h3]
  readonly verticalSliders = [this.v1, this.v2, this.v3, this.vA]
  readonly allSliders = [...this.horizontalSliders, ...this.verticalSliders]

  #animationTime = 0

  resetAllSliders = () => {
    for (const slider of this.allSliders) {
      slider.reset()
    }
  }

  animate = (deltaTime: number): void => {
    this.#animationTime += deltaTime
    // Horizontal: smooth sine wave covering the full range
    this.h3.value = Math.max(0, Math.min(50, 25 + Math.sin(this.#animationTime * 0.002) * 25))
    // Vertical: smooth cosine wave covering the full range
    this.vA.value = Math.max(0, Math.min(100, 50 + Math.cos(this.#animationTime * 0.0015) * 50))
  }

  <template>
    {{! Register the demo keys to show console and debug overlays ("`" and "." respectively) }}
    <DemoKeys />

    {{!--
      This is how we hook up with OpenTui renderer's `frameCallback`. The `animate` function
      will be called for every tick.
    --}}
    <AnimationTick @fps={{60}} @onTick={{this.animate}} />

    <Box
      @id="slider-demo-main-container"
      @flexGrow={{1}}
      @maxHeight="100%"
      @maxWidth="100%"
      @flexDirection="column"
      @backgroundColor="#1a1b26"
      {{onKey "r" this.resetAllSliders}}
    >
      <Box
        @id="sliders-container"
        @width="100%"
        @flexGrow={{1}}
        @flexDirection="column"
        @backgroundColor="#1a1b26"
        @padding={{2}}
      >
        {{#each this.horizontalSliders key="key" as |slider|}}
          <Box
            @width="100%"
            @flexDirection="column"
            @backgroundColor="#24283b"
            @marginBottom={{1}}
            @padding={{1}}
          >
            <Text><B @fg={{slider.color}}>{{slider.label}}</B> <Span @fg={{MUTED}}>{{slider.description}}</Span></Text>
            <Text><B @fg={{slider.color}}>Value:</B> {{slider.formattedValue}}</Text>
            <Slider
              @orientation={{slider.options.orientation}}
              @width={{slider.options.width}}
              @height={{slider.options.height}}
              @min={{slider.options.min}}
              @max={{slider.options.max}}
              @viewPortSize={{slider.options.viewPortSize}}
              @value={{slider.value}}
              @backgroundColor="#414868"
              @foregroundColor={{slider.color}}
              {{on "change" slider.handleChange}}
            />
          </Box>
        {{/each}}

        <Box
          @id="vertical-container"
          @width="100%"
          @height={{17}}
          @flexDirection="row"
          @backgroundColor="#1a1b26"
          @marginBottom={{1}}
          @padding={{1}}
        >
          {{#each this.verticalSliders key="key" as |slider|}}
            <Box
              @width={{slider.options.containerWidth}}
              @height="100%"
              @flexDirection="column"
              @alignItems="flex-end"
              @backgroundColor="#24283b"
              @marginRight={{1}}
              @padding={{1}}
            >
              <Box @flexDirection="row" @height="100%" @flexGrow={{1}}>
                <Text @width={{3}}><B @fg={{slider.color}}>{{slider.label}}</B><Br /><Span @fg={{MUTED}}>{{slider.description}}</Span></Text>
                <Slider
                  @orientation={{slider.options.orientation}}
                  @width={{slider.options.width}}
                  @height={{slider.options.height}}
                  @min={{slider.options.min}}
                  @max={{slider.options.max}}
                  @viewPortSize={{slider.options.viewPortSize}}
                  @value={{slider.value}}
                  @backgroundColor="#414868"
                  @foregroundColor={{slider.color}}
                  {{on "change" slider.handleChange}}
                />
              </Box>
              <Text><B @fg={{slider.color}}>{{slider.formattedValue}}</B></Text>
            </Box>
          {{/each}}
        </Box>

        {{! Spacer }}
        <Box @width="100%" @flexGrow={{1}} />
      </Box>

      <Box @id="instructions" @width="100%" @flexDirection="column" @backgroundColor="#2a2b3a" @paddingLeft={{1}}>
        <Text><B @fg="#7aa2f7">Slider Demo</B> <Span @fg={{MUTED}}>-</Span> <B @fg="#FFFF00">Mouse</B> <Span @fg="#c0caf5">Click & drag on sliders</Span> <Span @fg={{MUTED}}>|</Span> <B @fg="#FFAA00">R</B> <Span @fg="#c0caf5">Reset all</Span></Text>
        <Text><B @fg="#7aa2f7">Features:</B> <Span @fg="#c0caf5">Different ranges, step sizes, orientations & dimensions (1-5 height/width)</Span></Text>
      </Box>
    </Box>
  </template>
}

if (import.meta.main) {
  const renderer = await createCliRenderer({
    exitOnCtrlC: true,
  })

  createRoot(renderer).render(App)
}
