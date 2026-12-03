import type { ComponentLike } from "@glint/template"
import { TimeToFirstDrawRenderable } from "@opentui/core"
import type { TimeToFirstDrawSignature } from "../types/components.js"
import type { TimeToFirstDrawProps } from "../types/elements.js"
import { createRenderableComponent } from "./create-renderable-component.js"

export type { TimeToFirstDrawProps }

export const TimeToFirstDraw = createRenderableComponent(
  TimeToFirstDrawRenderable,
) as unknown as ComponentLike<TimeToFirstDrawSignature>
