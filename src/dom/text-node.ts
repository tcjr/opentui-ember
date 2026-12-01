import {
  type BaseRenderable,
  isTextNodeRenderable,
  TextNodeRenderable,
  TextRenderable,
  type TextNodeOptions,
} from "@opentui/core"
import { getNextId } from "../utils/id-counter.js"
import type { OpenTUIDocument } from "./document.js"
import { NODE_TYPE, OpenTUINode } from "./node.js"

export class EmberTextNode extends TextNodeRenderable {
  public static override fromString(text: string, options: Partial<TextNodeOptions> = {}): EmberTextNode {
    const node = new EmberTextNode(options)
    node.add(text)
    return node
  }
}

export function isTextContainerRenderable(
  renderable: BaseRenderable | null | undefined,
): renderable is TextRenderable | TextNodeRenderable {
  return renderable instanceof TextRenderable || isTextNodeRenderable(renderable)
}

export function normalizeTemplateText(value: string): string {
  if (/^\s*\n\s*$/.test(value)) {
    return ""
  }
  return value.replace(/^[ \t]*\n[ \t]*/, "").replace(/[ \t]*\n[ \t]*$/, "")
}

export interface TextNodeParentHost {
  readonly renderable: BaseRenderable | null
  mountChildRenderable(childNode: OpenTUINode): void
}

export class OpenTUITextNode extends OpenTUINode {
  public readonly nodeType = NODE_TYPE.TEXT_NODE
  public readonly nodeName = "#text"

  private _data: string
  private _isDynamicUpdate = false
  private _hasBeenMounted = false
  private _renderable: EmberTextNode | null = null

  constructor(ownerDocument: OpenTUIDocument, data = "") {
    super(ownerDocument)
    this._data = String(data)
  }

  public get hasBeenMounted(): boolean {
    return this._hasBeenMounted
  }

  public markMounted(): void {
    this._hasBeenMounted = true
  }

  public rebindDocument(targetDocument: OpenTUIDocument): void {
    if (this._hasBeenMounted || this._renderable !== null) {
      throw new Error("Cannot move renderables between native scenes")
    }
    this.ownerDocument = targetDocument
  }

  public get renderable(): EmberTextNode | null {
    return this._renderable
  }

  public get data(): string {
    return this._data
  }

  public set data(value: string) {
    this.setData(value, true)
  }

  public get nodeValue(): string {
    return this._data
  }

  public set nodeValue(value: string | null) {
    this.setData(value ?? "", true)
  }

  public get textContent(): string {
    return this._data
  }

  public set textContent(value: string) {
    this.setData(value ?? "", true)
  }

  public getRenderedText(): string {
    return this._isDynamicUpdate ? this._data : normalizeTemplateText(this._data)
  }

  public ensureRenderable(): EmberTextNode | null {
    const rendered = this.getRenderedText()
    if (!this._renderable) {
      if (rendered === "") {
        return null
      }
      this._renderable = EmberTextNode.fromString(rendered, { id: getNextId("text-node") })
    }
    return this._renderable
  }

  private setData(value: string, isDynamic: boolean): void {
    this._data = String(value)
    if (isDynamic) {
      this._isDynamicUpdate = true
    }

    const parent = this.parentNode as (OpenTUINode & Partial<TextNodeParentHost>) | null
    const parentRenderable = parent?.renderable
    if (!parent || !parentRenderable) {
      return
    }

    if (!isTextContainerRenderable(parentRenderable)) {
      if (/\S/.test(this._data)) {
        throw new Error(`Text must be created inside of a <Text> / <text> component: ${JSON.stringify(this._data)}`)
      }
      return
    }

    const rendered = this.getRenderedText()
    if (this._renderable) {
      this._renderable.replace(rendered, 0)
    } else if (rendered !== "" && typeof parent.mountChildRenderable === "function") {
      parent.mountChildRenderable(this)
    }
  }
}
