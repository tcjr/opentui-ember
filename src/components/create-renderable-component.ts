import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import { precompileTemplate } from "@ember/template-compilation"
import { registerRenderable } from "../dom/registry.js"
import type { ExtractRenderableOptions, RenderableConstructor } from "../types/elements.js"
import type { ExtendedRenderableComponent } from "../types/components.js"
import { applyProps } from "./apply-props.js"

const renderableTemplate = precompileTemplate(
  `{{#let (element this.elementTagName) as |Tag|}}{{#if (has-block)}}<Tag {{applyProps this.args}} ...attributes>{{yield}}</Tag>{{else}}<Tag {{applyProps this.args}} ...attributes />{{/if}}{{/let}}`,
  {
    strictMode: true,
    scope: () => ({ applyProps }),
  },
)

export interface CreateRenderableComponentOptions<TConstructor extends RenderableConstructor> {
  /**
   * Options passed to the renderable's constructor. Ember creates a renderable before it applies the
   * component's args, so use this for options the constructor requires; the args then override them.
   */
  constructorOptions?: Partial<ExtractRenderableOptions<TConstructor>>
}

/** Wraps an OpenTUI renderable class in an Ember component that renders it. */
export function createRenderableComponent<TConstructor extends RenderableConstructor>(
  Ctor: TConstructor,
  options?: CreateRenderableComponentOptions<TConstructor>,
): ExtendedRenderableComponent<TConstructor> {
  const elementTagName = registerRenderable(Ctor, options?.constructorOptions as Record<string, unknown> | undefined)

  class OpenTUIRenderableComponent extends Component {
    public readonly elementTagName = elementTagName

    static {
      setComponentTemplate(renderableTemplate, this)
    }
  }

  return OpenTUIRenderableComponent as unknown as ExtendedRenderableComponent<TConstructor>
}
