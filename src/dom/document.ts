import {
  type BaseRenderable,
  ImageRenderable,
  isRenderable,
  type RenderContext,
  type RootRenderable,
} from "@opentui/core"
import { createRegisteredRenderable } from "./registry.js"
import { OpenTUIComment } from "./comment.js"
import { OpenTUIElement } from "./element.js"
import { OpenTUIDocumentFragment } from "./fragment.js"
import { NODE_TYPE, OpenTUINode } from "./node.js"
import { OpenTUITextNode } from "./text-node.js"

export class OpenTUIDocument extends OpenTUINode {
  public readonly nodeType = NODE_TYPE.DOCUMENT_NODE
  public readonly nodeName = "#document"
  public readonly renderContext: RenderContext

  private readonly _pendingDestroy = new Set<BaseRenderable>()
  private _destroyScheduled = false
  private _disposed = false

  constructor(renderContext: RenderContext) {
    // OpenTUIDocument is its own ownerDocument.
    super(null as unknown as OpenTUIDocument)
    this.ownerDocument = this
    this.renderContext = renderContext
  }

  public get textContent(): string {
    return ""
  }

  public set textContent(_value: string) {
    // Document.textContent setter is a no-op per DOM spec.
  }

  public createElement(tagName: string): OpenTUIElement {
    return this.createElementInternal(tagName, "http://www.w3.org/1999/xhtml")
  }

  public createElementNS(namespaceURI: string | null, tagName: string): OpenTUIElement {
    return this.createElementInternal(tagName, namespaceURI)
  }

  public createTextNode(data = ""): OpenTUITextNode {
    return new OpenTUITextNode(this, data)
  }

  public createComment(data = ""): OpenTUIComment {
    return new OpenTUIComment(this, data)
  }

  public createDocumentFragment(): OpenTUIDocumentFragment {
    return new OpenTUIDocumentFragment(this)
  }

  public wrapRootRenderable(root: RootRenderable): OpenTUIElement<RootRenderable> {
    return new OpenTUIElement(this, "opentui-root", root)
  }

  public schedulePendingDestroy(renderable: BaseRenderable): void {
    if (this._disposed || (isRenderable(renderable) && renderable.isDestroyed)) {
      return
    }
    this._pendingDestroy.add(renderable)
    if (!this._destroyScheduled) {
      this._destroyScheduled = true
      queueMicrotask(() => this.flushPendingDestroys())
    }
  }

  public cancelPendingDestroy(renderable: BaseRenderable): void {
    this._pendingDestroy.delete(renderable)
  }

  public flushPendingDestroys(): void {
    this._destroyScheduled = false
    if (this._disposed || this._pendingDestroy.size === 0) {
      this._pendingDestroy.clear()
      return
    }

    const batch = Array.from(this._pendingDestroy)
    this._pendingDestroy.clear()

    for (const renderable of batch) {
      if (!renderable.parent && !(isRenderable(renderable) && renderable.isDestroyed)) {
        if (renderable instanceof ImageRenderable) {
          renderable.source = undefined
        }
        renderable.destroyRecursively()
      }
    }
  }

  public markDisposed(): void {
    this._disposed = true
    this._pendingDestroy.clear()
  }

  public createBackingRenderable(tagName: string, idOverride?: string): BaseRenderable | null {
    const renderable = createRegisteredRenderable(tagName, this.renderContext, idOverride)
    if (renderable) {
      return renderable
    }
    // Glimmer DOMOperations creates a detached "div" (uselessElement) per Renderer instance.
    if (tagName === "div") {
      return null
    }
    throw new Error(
      `[OpenTUI/Ember] Unknown element <${tagName}>. Use OpenTUI components such as <Box> and <Text>, or wrap a custom renderable with createRenderableComponent().`,
    )
  }

  private createElementInternal(tagName: string, namespaceURI: string | null): OpenTUIElement {
    const renderable = this.createBackingRenderable(tagName)
    return new OpenTUIElement(this, tagName, renderable, namespaceURI)
  }
}
