import type { BaseRenderable, RenderContext } from "@opentui/core"
import type { RenderableConstructor } from "../types/elements.js"
import { getNextId } from "../utils/id-counter.js"

interface RegisteredRenderable {
  Ctor: RenderableConstructor
  idPrefix: string
  constructorOptions: Record<string, unknown> | undefined
}

// Glimmer only creates elements through `document.createElement(tagName)`, so each renderable
// component needs a tag name. These names are generated here and never part of the public API.
const tagNameByConstructor = new Map<RenderableConstructor, string>()
const registeredByTagName = new Map<string, RegisteredRenderable>()

function idPrefixFor(Ctor: RenderableConstructor): string {
  const name = Ctor.name.replace(/Renderable$/, "")
  const kebab = name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
  return kebab.length > 0 ? kebab : "renderable"
}

/**
 * Returns the internal element tag name for a renderable constructor, registering it on first use.
 *
 * `constructorOptions` are passed to the constructor along with the id, for options it needs before
 * the component's args are applied. A registration with them gets its own tag name.
 */
export function registerRenderable(Ctor: RenderableConstructor, constructorOptions?: Record<string, unknown>): string {
  if (!constructorOptions) {
    const existing = tagNameByConstructor.get(Ctor)
    if (existing) {
      return existing
    }
  }

  const idPrefix = idPrefixFor(Ctor)
  let tagName = `opentui-${idPrefix}`
  for (let suffix = 2; registeredByTagName.has(tagName); suffix++) {
    tagName = `opentui-${idPrefix}-${suffix}`
  }

  if (!constructorOptions) {
    tagNameByConstructor.set(Ctor, tagName)
  }
  registeredByTagName.set(tagName, {
    Ctor,
    idPrefix,
    constructorOptions: constructorOptions ? { ...constructorOptions } : undefined,
  })
  return tagName
}

/** Creates the renderable registered for `tagName`, or returns `undefined` if none is registered. */
export function createRegisteredRenderable(
  tagName: string,
  renderContext: RenderContext,
  idOverride?: string,
): BaseRenderable | undefined {
  const registered = registeredByTagName.get(tagName)
  if (!registered) {
    return undefined
  }
  const id = idOverride && idOverride.length > 0 ? idOverride : getNextId(registered.idPrefix)
  return new registered.Ctor(renderContext, { ...registered.constructorOptions, id })
}
