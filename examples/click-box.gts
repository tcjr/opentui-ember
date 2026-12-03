import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { Box, createRoot, on, Text } from "@opentui/ember"
import { CliRenderer, createCliRenderer } from "@opentui/core"
import DemoKeys from './lib/demo-keys.gts';

const COLORS = ['#1a1a2e', '#4a0e8f', '#0e4a8f', '#0e8f4a', '#8f4a0e', '#8f0e4a'];
const LABELS = ['Click me!', 'Nice!', 'Again!', 'Keep going!', 'On fire! 🔥', 'Legend! 🏆'];

let renderer: CliRenderer|undefined;

function quit() {
  renderer?.destroy();
}

class ClickBox extends Component {
  @tracked clickCount = 0;
  @tracked isHovered = false;

  onClick = () => {
    this.clickCount++;
    console.log(`Clicked! Count is now ${this.clickCount}`);
  };
  onMouseEnter = () => { this.isHovered = true; };
  onMouseLeave = () => { this.isHovered = false; };

  get colorIndex() {
    return this.clickCount % COLORS.length;
  }

  get bg() {
    return this.isHovered
      ? COLORS[(this.colorIndex + 1) % COLORS.length]
      : COLORS[this.colorIndex];
  }

  get label() {
    return LABELS[this.colorIndex];
  }

  <template>
    <Box
      {{on "mousedown" this.onClick}}
      {{on "mousemove" this.onMouseEnter}}
      {{on "mouseout" this.onMouseLeave}}
      @backgroundColor={{this.bg}}
      @width={{30}}
      @height={{5}}
      @alignItems="center"
      @justifyContent="center"
      @flexDirection="column"
      @borderStyle="rounded"
      @borderColor={{if this.isHovered "white" "gray"}}
      @gap={{1}}
    >
      <Text @fg="white">{{this.label}}</Text>
      <Text @fg="white">clicks: {{this.clickCount}}</Text>
    </Box>
    <DemoKeys />
  </template>
}

if (import.meta.main) {
  renderer = await createCliRenderer();
  createRoot(renderer).render(ClickBox);
}
