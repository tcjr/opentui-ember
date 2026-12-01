import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import { getOwner } from "@ember/owner"
import { precompileTemplate } from "@ember/template-compilation"
import type { Reference } from "@glimmer/interfaces"
import { createComputeRef } from "@glimmer/reference"
import { createCapturedArgs, curry, EMPTY_POSITIONAL } from "@glimmer/runtime"
import { getComponentCatalogue } from "../catalogue/catalogue.js"
import type { EmberComponent } from "../runtime/mount.js"
import type { DynamicProps, DynamicSignature } from "../types/components.js"
import { createRenderableComponent } from "./create-renderable-component.js"

const dynamicRenderableComponentCache = new Map<string, EmberComponent>()

function getDynamicRenderableComponent(tagName: string): EmberComponent {
  let cached = dynamicRenderableComponentCache.get(tagName)
  if (!cached) {
    // Validate early if unknown, matching Solid's createElement(tag) semantics on render,
    // while still resolving catalogue lookups dynamically at element creation time.
    cached = createRenderableComponent(tagName)
    dynamicRenderableComponentCache.set(tagName, cached)
  }
  return cached
}

const dynamicTemplate = precompileTemplate(
  `{{#if this.curriedComponent}}{{#if (has-block)}}<this.curriedComponent ...attributes>{{yield}}</this.curriedComponent>{{else}}<this.curriedComponent ...attributes />{{/if}}{{/if}}`,
  {
    strictMode: true,
  },
)

export class Dynamic<TArgs extends Record<string, unknown> = Record<string, unknown>> extends Component<
  DynamicSignature<TArgs>
> {
  private cachedTarget: EmberComponent | null = null
  private cachedPropKeys = new Set<string>()
  private cachedCurried: unknown = null

  public get curriedComponent(): any {
    const rawTarget = this.args.component
    if (rawTarget === undefined || rawTarget === null) {
      this.cachedTarget = null
      this.cachedPropKeys.clear()
      this.cachedCurried = null
      return null
    }

    let resolved: EmberComponent
    if (typeof rawTarget === "string") {
      // Ensure unknown tags fail predictably even if deferred, or resolve from catalogue.
      getComponentCatalogue()
      resolved = getDynamicRenderableComponent(rawTarget)
    } else {
      resolved = rawTarget as EmberComponent
    }

    const props = this.args.props
    const nextKeys = props ? Object.keys(props) : []

    let hasNewKey = false
    for (const key of nextKeys) {
      if (!this.cachedPropKeys.has(key)) {
        hasNewKey = true
        break
      }
    }

    if (this.cachedCurried && this.cachedTarget === resolved && !hasNewKey) {
      return this.cachedCurried
    }

    const owner = getOwner(this)
    if (!owner) {
      return resolved
    }

    const namedRefs: Record<string, Reference> = {}
    for (const key of nextKeys) {
      namedRefs[key] = createComputeRef(() => {
        return this.args.props?.[key]
      })
    }

    const captured = createCapturedArgs(namedRefs, EMPTY_POSITIONAL)
    // CurriedType.Component === 0, resolved = false so Glimmer wraps the component class/template.
    const curried = curry(0 as any, resolved as object, owner, captured, false)

    this.cachedTarget = resolved
    this.cachedPropKeys = new Set(nextKeys)
    this.cachedCurried = curried
    return curried
  }

  static {
    setComponentTemplate(dynamicTemplate, this)
  }
}

export type { DynamicProps }
