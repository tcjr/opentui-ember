import { registerDestructor } from "@ember/destroyable"
import { getTimelineEngine, Timeline, type TimelineOptions } from "@opentui/core"
import { getRenderer } from "./owner.js"

/**
 * Owns the timelines an app creates on its renderer's timeline engine.
 *
 * Inject it with `@service("opentui-timeline")`. A caller that creates a timeline releases it when it is done,
 * usually in `willDestroy`; any timeline still held when the owner is destroyed is released then.
 */
export class TimelineService {
  private readonly timelines = new Set<Timeline>()

  constructor() {
    registerDestructor(this, () => {
      for (const timeline of this.timelines) {
        this.release(timeline)
      }
    })
  }

  /** Creates a timeline on this renderer's engine; it plays unless `autoplay` is false. */
  public create(options: TimelineOptions = {}): Timeline {
    const renderer = getRenderer(this)
    if (!renderer) {
      throw new Error("No renderer found")
    }

    const timeline = new Timeline(options)
    if (options.autoplay !== false) {
      timeline.play()
    }
    getTimelineEngine(renderer).register(timeline)
    this.timelines.add(timeline)
    return timeline
  }

  /** Stops a timeline created by `create` and removes it from the engine. */
  public release(timeline: Timeline): void {
    if (!this.timelines.delete(timeline)) {
      return
    }
    const renderer = getRenderer(this)
    try {
      timeline.pause()
    } finally {
      if (renderer && !renderer.isDestroyed) {
        getTimelineEngine(renderer).unregister(timeline)
      }
    }
  }
}
