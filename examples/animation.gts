import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import type Owner from "@ember/owner"
import { createCliRenderer, TextAttributes } from "@opentui/core"
import { Box, createRoot, Text, useTimeline } from "@opentui/ember"

type Stats = {
  cpu: number
  memory: number
  network: number
  disk: number
}

const STATS_MAP = [
  { name: "CPU", key: "cpu", color: "#6a5acd" },
  { name: "Memory", key: "memory", color: "#4682b4" },
  { name: "Network", key: "network", color: "#20b2aa" },
  { name: "Disk", key: "disk", color: "#daa520" },
] as const

export class App extends Component {
  @tracked stats: Stats = { cpu: 0, memory: 0, network: 0, disk: 0 }

  constructor(owner: Owner, args: Record<string, never>) {
    super(owner, args)

    const timeline = useTimeline(this, {
      duration: 3000,
      loop: false,
    })

    // The timeline mutates this plain object in place; each update copies it into tracked state.
    const target: Stats = { ...this.stats }
    timeline.add(
      target,
      {
        cpu: 85,
        memory: 70,
        network: 95,
        disk: 60,
        duration: 3000,
        ease: "linear",
        onUpdate: (values) => {
          this.stats = { ...values.targets[0] }
        },
      },
      0,
    )
  }

  get rows() {
    return STATS_MAP.map((stat) => {
      const value = this.stats[stat.key]
      return {
        ...stat,
        percent: `${Math.round(value)}%`,
        width: `${value}%` as const,
      }
    })
  }

  <template>
    <Box
      @title="System Monitor"
      @margin={{1}}
      @padding={{1}}
      @border={{true}}
      @marginLeft={{2}}
      @marginRight={{2}}
      @borderStyle="single"
      @borderColor="#4a4a4a"
    >
      {{#each this.rows key="key" as |row|}}
        <Box>
          <Box @flexDirection="row" @justifyContent="space-between">
            <Text>{{row.name}}</Text>
            <Text @attributes={{TextAttributes.DIM}}>{{row.percent}}</Text>
          </Box>
          <Box @backgroundColor="#333333">
            <Box @width={{row.width}} @height={{1}} @backgroundColor={{row.color}} />
          </Box>
        </Box>
      {{/each}}
    </Box>
  </template>
}

if (import.meta.main) {
  const renderer = await createCliRenderer()
  createRoot(renderer).render(App)
}
