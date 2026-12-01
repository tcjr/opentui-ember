import { expect, test } from "bun:test"
import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { createTimeline, type Timeline } from "@opentui/core"
import { ManualClock } from "@opentui/core/testing"
import { Text, onAnimationTick, testRender, useTimeline } from "../index.js"

test("createTimeline without a renderer animates after testRender()", async () => {
  const clock = new ManualClock()

  class App extends Component {
    <template>
      <Text>timeline</Text>
    </template>
  }

  const setup = await testRender(App, { width: 10, height: 1, clock })
  try {
    setup.renderer.pause()
    const value = { x: 0 }
    createTimeline({ duration: 25 }).add(value, { x: 100, duration: 100 })
    clock.advance(25)
    await setup.renderOnce()
    expect(value.x).toBe(25)
  } finally {
    setup.renderer.destroy()
    await setup.renderer.closed
  }
})

test("useTimeline keeps roots independent; createTimeline() without a renderer follows the last render()", async () => {
  const timelines: Timeline[] = []

  class App extends Component {
    constructor(owner: any, args: any) {
      super(owner, args)
      timelines.push(useTimeline(this, { autoplay: false }))
    }

    <template>
      <Text>timeline</Text>
    </template>
  }

  const firstClock = new ManualClock()
  const secondClock = new ManualClock()
  const first = await testRender(App, { width: 10, height: 1, clock: firstClock })
  const second = await testRender(App, { width: 10, height: 1, clock: secondClock })
  try {
    first.renderer.pause()
    second.renderer.pause()
    timelines[0]!.play()
    timelines[1]!.play()
    const free = createTimeline({ duration: 30 })

    firstClock.advance(20)
    await first.renderOnce()
    expect([timelines[0]!.currentTime, timelines[1]!.currentTime, free.currentTime]).toEqual([20, 0, 0])

    first.renderer.destroy()
    await first.renderer.closed

    secondClock.advance(30)
    await second.renderOnce()
    expect([timelines[1]!.currentTime, free.currentTime]).toEqual([30, 30])
  } finally {
    if (!first.renderer.isDestroyed) first.renderer.destroy()
    if (!second.renderer.isDestroyed) second.renderer.destroy()
    await Promise.all([first.renderer.closed, second.renderer.closed])
  }
})

test("onAnimationTick updates on the tick's own frame and pauses with an undefined rate", async () => {
  const clock = new ManualClock()

  class TickState {
    @tracked fps: number | undefined = 20
  }
  const tickState = new TickState()

  class App extends Component {
    @tracked count = 0

    constructor(owner: any, args: any) {
      super(owner, args)
      onAnimationTick(
        this,
        () => tickState.fps,
        (_deltaTime, ticks) => {
          this.count += ticks
        },
      )
    }

    <template>
      <Text>{{this.count}}</Text>
    </template>
  }

  const setup = await testRender(App, { width: 4, height: 1, clock, targetFps: 60, maxFps: 60 })
  try {
    let frames = 0
    setup.renderer.on("frame", () => {
      frames += 1
    })

    const runWindow = async () => {
      frames = 0
      for (let i = 0; i < 4000; i++) {
        if (i % 4 === 0) clock.advance(1)
        await new Promise((resolve) => setImmediate(resolve))
      }
      await setup.settled()
      return [frames, setup.captureCharFrame().trim()] as const
    }

    const playing = await runWindow()
    tickState.fps = undefined
    await setup.settled()
    const paused = await runWindow()

    expect({ playing, paused, timers: clock.pendingTimerCount }).toEqual({
      playing: [21, "20"],
      paused: [0, "20"],
      timers: 0,
    })
  } finally {
    setup.renderer.destroy()
    await setup.renderer.closed
  }
})
