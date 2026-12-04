import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import type Owner from "@ember/owner"
import { service } from "@ember/service"
import type { EasingFunctions, Timeline } from "@opentui/core"
import type { TimelineService } from "../runtime/timeline-service.js"

export type TweenValues = Record<string, number>

export interface TweenProps<T extends TweenValues> {
  /** Starting values. */
  from: T
  /** End values; keys not in `from` are ignored. */
  to: Partial<T>
  /** Length of one pass in milliseconds. */
  duration: number
  ease?: EasingFunctions
  /** Restart from `@from` after each pass. */
  loop?: boolean
  /** Start playing on render. Default `true`; pass `false` and call `timeline.play()` from the block. */
  autoplay?: boolean
  onComplete?: () => void
}

export interface TweenSignature<T extends TweenValues> {
  Args: TweenProps<T>
  Blocks: {
    default: [values: T, timeline: Timeline]
  }
}

/**
 * Animates a set of numbers from `@from` to `@to` and yields the current values, plus the timeline that drives them.
 *
 * Arguments are read once, when the component is created. To run a different tween, render a new `<Tween>`, for
 * example by keying it in an `{{#each}}`.
 *
 * ```hbs
 * <Tween @from={{hash x=0}} @to={{hash x=100}} @duration={{1000}} as |values|>
 *   <Text>{{values.x}}</Text>
 * </Tween>
 * ```
 */
export class Tween<T extends TweenValues> extends Component<TweenSignature<T>> {
  @service("opentui-timeline") declare private timelines: TimelineService

  @tracked public values: T
  public readonly timeline: Timeline

  constructor(owner: Owner, args: TweenProps<T>) {
    super(owner, args)

    const { from, to, duration, ease, loop, autoplay, onComplete } = args
    this.values = { ...from }

    // The timeline writes into this untracked copy; each update publishes a fresh object to `values`.
    const target = { ...from }
    const endValues: TweenValues = {}
    for (const key of Object.keys(from)) {
      const end = to[key]
      if (typeof end === "number") {
        endValues[key] = end
      }
    }

    this.timeline = this.timelines.create({ duration, loop, autoplay, onComplete })
    this.timeline.add(target, {
      ...endValues,
      duration,
      ease,
      onUpdate: (animation) => {
        this.values = { ...animation.targets[0] }
      },
    })
  }

  override willDestroy(): void {
    super.willDestroy()
    this.timelines.release(this.timeline)
  }

  <template>{{yield this.values this.timeline}}</template>
}
