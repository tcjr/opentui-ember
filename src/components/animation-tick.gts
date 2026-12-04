import Component from "@glimmer/component"
import type { AnimationTickCallback } from "@opentui/core"
import { onAnimationTick, type AnimationTickHandle } from "../hooks/lifecycle.js"

export interface AnimationTickProps {
  /** Ticks per second. Undefined, non-finite, or `<= 0` pauses it. */
  fps?: number
  /** Called on each tick; tracked changes it makes draw in the tick's frame. */
  onTick: AnimationTickCallback
  /** How early a tick may run to share a frame, in ms, below the interval. Default: half the interval. */
  tolerance?: number
}

export interface AnimationTickSignature {
  Args: AnimationTickProps
}

/**
 * Renders nothing; calls `@onTick` at `@fps` on the renderer's shared animation clock while it is rendered.
 *
 * ```hbs
 * <AnimationTick @fps={{if this.animating 20}} @onTick={{this.advance}} />
 * ```
 */
export class AnimationTick extends Component<AnimationTickSignature> {
  private handle: AnimationTickHandle | undefined
  private tolerance: number | undefined

  // Reads @onTick on every tick, so a new callback takes effect without resubscribing.
  private readonly tick: AnimationTickCallback = (deltaTime, ticks, time) => {
    this.args.onTick(deltaTime, ticks, time)
  }

  // Rendering this reads @fps and @tolerance, so the subscription follows them.
  get subscription(): undefined {
    const { fps, tolerance } = this.args
    if (this.handle && tolerance === this.tolerance) {
      this.handle.setFps(fps)
      return undefined
    }

    // Subscribe before stopping the old handle, so a rejected tolerance keeps the current ticker.
    const next = onAnimationTick(this, fps, this.tick, tolerance === undefined ? undefined : { tolerance })
    this.handle?.stop()
    this.handle = next
    this.tolerance = tolerance
    return undefined
  }

  <template>{{this.subscription}}</template>
}
