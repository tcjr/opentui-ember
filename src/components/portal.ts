import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import { registerDestructor } from "@ember/destroyable"
import type Owner from "@ember/owner"
import { precompileTemplate } from "@ember/template-compilation"
import { type BaseRenderable, BoxRenderable, isRenderable, Renderable, type RenderContext } from "@opentui/core"
import { OpenTUIDocument } from "../dom/document.js"
import { OpenTUIElement } from "../dom/element.js"
import { registerRenderable } from "../dom/registry.js"
import { useRenderer } from "../hooks/lifecycle.js"
import type { PortalProps, PortalSignature } from "../types/components.js"

const BOX_TAG_NAME = registerRenderable(BoxRenderable)

const portalTemplate = precompileTemplate(
  `{{#in-element this.portalElement insertBefore=null}}{{yield}}{{/in-element}}`,
  {
    strictMode: true,
  },
)

export class Portal extends Component<PortalSignature> {
  private currentTarget: BaseRenderable | null = null
  private currentContainer: BoxRenderable | null = null
  private currentElement: OpenTUIElement<BoxRenderable> | null = null
  private currentDoc: OpenTUIDocument | null = null
  private lastRefCallback: ((container: BoxRenderable) => void) | undefined = undefined
  private readonly docs = new Set<OpenTUIDocument>()

  constructor(owner: Owner, args: PortalProps) {
    super(owner, args)
    registerDestructor(this, () => {
      this.teardownPortal()
    })
  }

  private teardownPortal(): void {
    const container = this.currentContainer
    const target = this.currentTarget

    this.currentContainer = null
    this.currentTarget = null
    this.currentElement = null
    this.currentDoc = null
    this.lastRefCallback = undefined

    if (container && target && container.parent === target && !(isRenderable(target) && target.isDestroyed)) {
      target.remove(container)
    }

    if (container && !container.isDestroyed) {
      container.destroyRecursively()
    }

    for (const doc of this.docs) {
      doc.flushPendingDestroys()
      doc.markDisposed()
    }
    this.docs.clear()
  }

  public get portalElement(): Element {
    const renderer = useRenderer(this)
    const rawMount = this.args.mount
    const targetRenderable: BaseRenderable =
      rawMount instanceof OpenTUIElement ? (rawMount.renderable ?? renderer.root) : (rawMount ?? renderer.root)

    const targetCtx: RenderContext = targetRenderable instanceof Renderable ? targetRenderable.ctx : renderer
    const nextScene = targetRenderable instanceof Renderable ? targetRenderable.ctx.nativeScene : renderer.nativeScene
    const currentScene =
      this.currentContainer instanceof Renderable ? this.currentContainer.ctx.nativeScene : renderer.nativeScene

    if (this.currentContainer && nextScene !== currentScene && this.currentContainer.getChildrenCount() !== 0) {
      throw new Error("Cannot retarget a Portal with existing nodes between native scenes")
    }

    if (!this.currentElement || !this.currentContainer) {
      const doc = new OpenTUIDocument(targetCtx)
      this.docs.add(doc)

      const boxEl = doc.createElement(BOX_TAG_NAME) as OpenTUIElement<BoxRenderable>
      targetRenderable.add(boxEl.renderable)

      this.currentTarget = targetRenderable
      this.currentContainer = boxEl.renderable
      this.currentElement = boxEl
      this.currentDoc = doc

      if (typeof this.args.ref === "function") {
        this.lastRefCallback = this.args.ref
        this.args.ref(boxEl.renderable)
      } else {
        this.lastRefCallback = undefined
      }
    } else if (nextScene !== currentScene) {
      // Switching native scenes while container is empty: allocate a fresh container in the new scene.
      const prevContainer = this.currentContainer
      const prevTarget = this.currentTarget
      const prevDoc = this.currentDoc

      const doc = new OpenTUIDocument(targetCtx)
      this.docs.add(doc)

      const boxEl = doc.createElement(BOX_TAG_NAME) as OpenTUIElement<BoxRenderable>
      targetRenderable.add(boxEl.renderable)

      this.currentTarget = targetRenderable
      this.currentContainer = boxEl.renderable
      this.currentElement = boxEl
      this.currentDoc = doc

      if (typeof this.args.ref === "function") {
        this.lastRefCallback = this.args.ref
        this.args.ref(boxEl.renderable)
      } else {
        this.lastRefCallback = undefined
      }

      if (prevTarget && prevContainer.parent === prevTarget && !(isRenderable(prevTarget) && prevTarget.isDestroyed)) {
        prevTarget.remove(prevContainer)
      }
      queueMicrotask(() => {
        if (!prevContainer.isDestroyed) {
          prevContainer.destroyRecursively()
        }
        if (prevDoc) {
          prevDoc.flushPendingDestroys()
          prevDoc.markDisposed()
          this.docs.delete(prevDoc)
        }
      })
    } else if (this.currentTarget !== targetRenderable) {
      // Same scene retarget: move the existing managed BoxRenderable container without tearing down {{#in-element}}.
      const prevTarget = this.currentTarget
      if (
        prevTarget &&
        this.currentContainer.parent === prevTarget &&
        !(isRenderable(prevTarget) && prevTarget.isDestroyed)
      ) {
        prevTarget.remove(this.currentContainer)
      }
      targetRenderable.add(this.currentContainer)
      this.currentTarget = targetRenderable

      if (typeof this.args.ref === "function") {
        this.lastRefCallback = this.args.ref
        this.args.ref(this.currentContainer)
      }
    } else if (this.args.ref !== this.lastRefCallback) {
      this.lastRefCallback = this.args.ref
      if (typeof this.args.ref === "function") {
        this.args.ref(this.currentContainer)
      }
    }

    return this.currentElement as unknown as Element
  }

  static {
    setComponentTemplate(portalTemplate, this)
  }
}
