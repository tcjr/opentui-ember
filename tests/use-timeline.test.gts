import { expect, test } from "bun:test"
import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { createTimeline, type Timeline } from "@opentui/core"
import { createTestRenderer, ManualClock } from "@opentui/core/testing"
import { hash } from "@ember/helper"
import { AnimationTick, Text, Tween, createRoot, onAnimationTick, settled, testRender, useTimeline } from "../index.js"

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

test("onAnimationTick updates on the tick's own frame and pauses with an undefined or non-positive rate", async () => {
  const clock = new ManualClock()
  let handle: ReturnType<typeof onAnimationTick> | undefined

  class App extends Component {
    @tracked count = 0

    constructor(owner: any, args: any) {
      super(owner, args)
      handle = onAnimationTick(this, 20, (_deltaTime, ticks) => {
        this.count += ticks
      })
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
    handle!.setFps(undefined)
    await setup.settled()
    const paused = await runWindow()

    // Non-positive, non-finite, and subnormal underflow rates also stay paused
    handle!.setFps(0)
    handle!.setFps(-5)
    handle!.setFps(Number.NaN)
    handle!.setFps(Number.MIN_VALUE)
    const stillPaused = await runWindow()

    // stop() permanently stops the handle
    handle!.stop()
    handle!.setFps(20)
    const afterStop = await runWindow()

    expect({ playing, paused, stillPaused, afterStop, timers: clock.pendingTimerCount }).toEqual({
      playing: [21, "20"],
      paused: [0, "20"],
      stillPaused: [0, "20"],
      afterStop: [0, "20"],
      timers: 0,
    })
  } finally {
    setup.renderer.destroy()
    await setup.renderer.closed
  }
})

test("onAnimationTick guards destroyed targets and preserves active subscription on RangeError", async () => {
  const clock = new ManualClock()
  const setup = await createTestRenderer({ width: 10, height: 1, clock, targetFps: 60, maxFps: 60 })
  let instance: object | undefined
  let handle: ReturnType<typeof onAnimationTick> | undefined
  let ticks = 0

  class App extends Component {
    constructor(owner: any, args: any) {
      super(owner, args)
      instance = this
      handle = onAnimationTick(
        this,
        10,
        (_deltaTime, count) => {
          ticks += count
        },
        { tolerance: 40 },
      )
    }

    <template>
      <Text>tick</Text>
    </template>
  }

  try {
    const root = createRoot(setup.renderer)
    root.render(App)
    await setup.renderOnce()

    // Subnormal MIN_VALUE pauses cleanly without throwing RangeError
    expect(() => handle!.setFps(Number.MIN_VALUE)).not.toThrow()
    handle!.setFps(10)

    // tolerance (40ms) >= interval (33.33ms at 30fps) throws RangeError, preserves prior 10fps ticker, and does not wedge currentFps
    expect(() => handle!.setFps(30)).toThrow(RangeError)
    expect(() => handle!.setFps(30)).toThrow(RangeError)

    const ticksBefore = ticks
    for (let i = 0; i < 400; i++) {
      if (i % 4 === 0) clock.advance(5)
      await new Promise((resolve) => setImmediate(resolve))
    }
    expect(ticks).toBeGreaterThan(ticksBefore)

    // Unmounting destroys the component while keeping the renderer alive; registering on an already-destroyed target must not subscribe
    root.unmount()
    await setup.renderOnce()
    expect(clock.pendingTimerCount).toBe(0)
    let destroyedTicks = 0
    const deadHandle = onAnimationTick(instance!, 20, () => {
      destroyedTicks += 1
    })
    deadHandle.setFps(20)
    expect(clock.pendingTimerCount).toBe(0)
    for (let i = 0; i < 200; i++) {
      if (i % 4 === 0) clock.advance(5)
      await new Promise((resolve) => setImmediate(resolve))
    }
    expect(destroyedTicks).toBe(0)
    expect(clock.pendingTimerCount).toBe(0)
  } finally {
    if (!setup.renderer.isDestroyed) setup.renderer.destroy()
    await setup.renderer.closed
  }
})

test("Tween yields values from the renderer's timeline and releases it when torn down", async () => {
  const clock = new ManualClock()
  let timeline: Timeline | undefined
  const capture = (t: Timeline) => {
    timeline = t
  }

  class State {
    @tracked shown = true
  }
  const state = new State()

  class App extends Component {
    <template>
      {{#if state.shown}}
        <Tween @from={{hash x=0}} @to={{hash x=100}} @duration={{100}} as |values t|>
          {{capture t}}
          <Text>x={{values.x}}</Text>
        </Tween>
      {{/if}}
    </template>
  }

  const setup = await testRender(App, { width: 10, height: 1, clock })
  try {
    setup.renderer.pause()
    clock.advance(25)
    await setup.renderOnce()
    await settled()
    await setup.renderOnce()
    expect(setup.captureCharFrame()).toContain("x=25")

    state.shown = false
    await settled()
    expect(timeline!.isPlaying).toBe(false)
    clock.advance(25)
    await setup.renderOnce()
    expect(timeline!.currentTime).toBe(25)
  } finally {
    setup.renderer.destroy()
    await setup.renderer.closed
  }
})

test("AnimationTick follows @fps and @onTick, and unsubscribes when removed", async () => {
  const clock = new ManualClock()

  class State {
    @tracked shown = true
    @tracked fps: number | undefined = 20
    @tracked step = 1
    @tracked count = 0
    add = (_deltaTime: number, ticks: number) => {
      this.count += ticks * this.step
    }
    addTen = (_deltaTime: number, ticks: number) => {
      this.count += ticks * 10
    }
    @tracked onTick = this.add
  }
  const state = new State()

  class App extends Component {
    <template>
      {{#if state.shown}}
        <AnimationTick @fps={{state.fps}} @onTick={{state.onTick}} />
      {{/if}}
      <Text>{{state.count}}</Text>
    </template>
  }

  const setup = await testRender(App, { width: 6, height: 1, clock, targetFps: 60, maxFps: 60 })
  try {
    const runWindow = async () => {
      const before = state.count
      for (let i = 0; i < 4000; i++) {
        if (i % 4 === 0) clock.advance(1)
        await new Promise((resolve) => setImmediate(resolve))
      }
      await setup.settled()
      return state.count - before
    }

    const playing = await runWindow()
    state.fps = undefined
    await settled()
    const paused = await runWindow()
    state.fps = 20
    state.onTick = state.addTen
    await settled()
    const swapped = await runWindow()
    state.shown = false
    await settled()
    const removed = await runWindow()

    expect({ playing, paused, swapped, removed, timers: clock.pendingTimerCount }).toEqual({
      playing: 20,
      paused: 0,
      swapped: 200,
      removed: 0,
      timers: 0,
    })
  } finally {
    setup.renderer.destroy()
    await setup.renderer.closed
  }
})
