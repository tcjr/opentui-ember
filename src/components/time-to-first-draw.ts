import type { ComponentLike } from "@glint/template"
import { TimeToFirstDrawRenderable } from "@opentui/core"
import { extend } from "../catalogue/catalogue.js"
import type { TimeToFirstDrawSignature } from "../types/components.js"
import type { TimeToFirstDrawProps } from "../types/elements.js"
import { createRenderableComponent } from "./create-renderable-component.js"

declare module "../types/elements.js" {
  interface OpenTUIComponents {
    time_to_first_draw: typeof TimeToFirstDrawRenderable
    "time-to-first-draw": typeof TimeToFirstDrawRenderable
  }
}

extend({
  time_to_first_draw: TimeToFirstDrawRenderable,
  "time-to-first-draw": TimeToFirstDrawRenderable,
})

export type { TimeToFirstDrawProps }

export const TimeToFirstDraw = createRenderableComponent(
  "time-to-first-draw",
) as unknown as ComponentLike<TimeToFirstDrawSignature>
