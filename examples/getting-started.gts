import { tracked } from "@glimmer/tracking"
import { CliRenderer, createCliRenderer } from "@opentui/core"
import { Box, createRoot, Text, onKey } from "opentui-ember"

let renderer: CliRenderer|undefined;
function quit() {
  renderer?.destroy();
}

// State
let count = tracked(0);
const changeCount = (d: number) => count.value += d;

const colorFor = (n:number) => {
  return n===0 ? '#ffffff' : (n<0 ? '#ff0000' : '#00ff00');
}

const App = <template>
  <Box
    @backgroundColor="#1131E9"
    @width={{50}}
    @alignItems="center"
    @justifyContent="center"
    {{onKey "escape" quit}}
    {{onKey "q" quit}}
    {{onKey "left" (fn changeCount -1)}}
    {{onKey "right" (fn changeCount 1)}}
    {{onKey "up" (fn changeCount 10)}}
    {{onKey "down" (fn changeCount -10)}}
  >
    <Text @fg="#DCE3FF">Hello, OpenTUI!</Text>
    <Text>From Ember</Text>
    <Box>
      <Text @fg={{colorFor count.value}}>
        Count: {{count.value}}
      </Text>
    </Box>
    <Box @padding={{1}}>
      <Text @fg="#AEBBFF">left/right -1/+1 | up/down +10/-10 | q quit</Text>
    </Box>

  </Box>
</template>;

// This little bit of bootstrap is here so we can run it from command line
if (import.meta.main) {
  renderer = await createCliRenderer();
  createRoot(renderer).render(App);
}



