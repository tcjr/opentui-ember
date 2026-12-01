import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import { precompileTemplate } from "@ember/template-compilation"
import type { RenderableConstructor } from "../types/elements.js"
import type { ExtendedRenderableComponent } from "../types/components.js"
import { applyProps } from "./apply-props.js"

const renderableTemplate = precompileTemplate(
  `{{#let (element this.elementTagName) as |Tag|}}{{#if (has-block)}}<Tag {{applyProps this.args}} ...attributes>{{yield}}</Tag>{{else}}<Tag {{applyProps this.args}} ...attributes />{{/if}}{{/let}}`,
  {
    strictMode: true,
    scope: () => ({ applyProps }),
  },
)

export function createRenderableComponent<TConstructor extends RenderableConstructor = RenderableConstructor>(
  tagName: string,
): ExtendedRenderableComponent<TConstructor> {
  const elementTagName = tagName.startsWith("opentui-") ? tagName : `opentui-${tagName}`

  class OpenTUIRenderableComponent extends Component {
    public readonly elementTagName = elementTagName

    static {
      setComponentTemplate(renderableTemplate, this)
    }
  }

  return OpenTUIRenderableComponent as unknown as ExtendedRenderableComponent<TConstructor>
}
