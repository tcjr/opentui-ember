import { get } from "@ember/helper"
import { createCliRenderer, TextAttributes, type Timeline } from "@opentui/core"
import { Box, createRoot, on, Text, Tween } from "@opentui/ember"

const STATS = [
  { name: "CPU", key: "cpu", color: "#6a5acd" },
  { name: "Memory", key: "memory", color: "#4682b4" },
  { name: "Network", key: "network", color: "#20b2aa" },
  { name: "Disk", key: "disk", color: "#daa520" },
] as const

const percentLabel = (value: number) => `${Math.round(value)}%`
const percentWidth = (value: number) => `${value}%` as const

const pause = (timeline: Timeline) => () => {
  timeline.pause()
}

const resume = (timeline: Timeline) => () => {
  // `play()` on a finished timeline restarts it, so only resume one that is still running.
  if (!timeline.isComplete) {
    timeline.play()
  }
}

/**
 * This demo demonstrates the <Tween> component and the relationship with
 * OpenTui's Timeline. In additional to the values, Tween yields OpenTui's
 * Timeline instance so it can be paused/resumed.
 */
export const AnimationDemo = <template>
  <Tween
    @from={{hash cpu=0 memory=0 network=0 disk=0}}
    @to={{hash cpu=85 memory=70 network=95 disk=60}}
    @duration={{3000}}
    @ease="linear"
    as |stats timeline|
  >
    <Box
      @title="System Monitor"
      @margin={{1}}
      @padding={{1}}
      @border={{true}}
      @marginLeft={{2}}
      @marginRight={{2}}
      @borderStyle="single"
      @borderColor="#4a4a4a"
      {{on "mouseover" (pause timeline)}}
      {{on "mouseout" (resume timeline)}}
    >
      {{#each STATS key="key" as |stat|}}
        <Box>
          <Box @flexDirection="row" @justifyContent="space-between">
            <Text>{{stat.name}}</Text>
            <Text @attributes={{TextAttributes.DIM}}>{{percentLabel (get stats stat.key)}}</Text>
          </Box>
          <Box @backgroundColor="#333333">
            <Box @width={{percentWidth (get stats stat.key)}} @height={{1}} @backgroundColor={{stat.color}} />
          </Box>
        </Box>
      {{/each}}
    </Box>
  </Tween>
</template>

if (import.meta.main) {
  const renderer = await createCliRenderer()
  createRoot(renderer).render(AnimationDemo)
}
