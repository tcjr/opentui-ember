import {
  type BaseRenderable,
  EditBufferRenderable,
  EmbeddedTerminalRenderable,
  ImageRenderable,
  InputRenderable,
  InputRenderableEvents,
  isEditBufferRenderable,
  isRenderable,
  isTextNodeRenderable,
  Renderable,
  SelectRenderable,
  SelectRenderableEvents,
  TabSelectRenderable,
  TabSelectRenderableEvents,
  TextareaRenderable,
  TextRenderable,
  VideoRenderable,
} from "@opentui/core"
import { log } from "../utils/log.js"
import { applyRenderableProp, applyRenderableProps, coerceHtmlAttributeValue } from "../utils/props.js"
import type { OpenTUIDocument } from "./document.js"
import { OpenTUIDocumentFragment } from "./fragment.js"
import { NODE_TYPE, OpenTUINode } from "./node.js"
import { isTextContainerRenderable, OpenTUITextNode, type TextNodeParentHost } from "./text-node.js"

type EventBinding = { kind: "property"; prop: string } | { kind: "emitter"; event: string }

interface EmitterListenerEntry {
  event: string
  wrapped: (...args: unknown[]) => void
}

interface BridgedListenerMeta {
  once: boolean
}

interface BridgedPropertySlot {
  prop: string
  listeners: Map<(...args: unknown[]) => void, BridgedListenerMeta>
  dispatcher: (...args: unknown[]) => void
}

const RENDERABLE_PROPERTY_EVENTS: Readonly<Record<string, string>> = {
  mouse: "onMouse",
  mousedown: "onMouseDown",
  mouseup: "onMouseUp",
  mousemove: "onMouseMove",
  mousedrag: "onMouseDrag",
  mousedragend: "onMouseDragEnd",
  mousedrop: "onMouseDrop",
  mouseover: "onMouseOver",
  mouseout: "onMouseOut",
  mousescroll: "onMouseScroll",
  keydown: "onKeyDown",
  paste: "onPaste",
  "size-change": "onSizeChange",
  "lifecycle-pass": "onLifecyclePass",
}

const EDIT_BUFFER_PROPERTY_EVENTS: Readonly<Record<string, string>> = {
  "content-change": "onContentChange",
  "cursor-change": "onCursorChange",
}

const IMAGE_PROPERTY_EVENTS: Readonly<Record<string, string>> = {
  load: "onLoad",
  error: "onError",
}

const VIDEO_PROPERTY_EVENTS: Readonly<Record<string, string>> = {
  ready: "onReady",
  error: "onError",
  end: "onEnd",
  play: "onPlay",
  pause: "onPause",
  seek: "onSeek",
  timeupdate: "onTimeUpdate",
}

const EMBEDDED_TERMINAL_PROPERTY_EVENTS: Readonly<Record<string, string>> = {
  data: "onData",
  "terminal-resize": "onTerminalResize",
  "screen-change": "onScreenChange",
}

function resolveEventBinding(renderable: BaseRenderable, type: string): EventBinding {
  if (renderable instanceof InputRenderable) {
    if (type === "submit") {
      return { kind: "emitter", event: InputRenderableEvents.ENTER }
    }
  } else if (renderable instanceof TextareaRenderable) {
    if (type === "submit") {
      return { kind: "property", prop: "onSubmit" }
    }
  }

  if (renderable instanceof SelectRenderable) {
    if (type === "change") {
      return { kind: "emitter", event: SelectRenderableEvents.SELECTION_CHANGED }
    }
    if (type === "select") {
      return { kind: "emitter", event: SelectRenderableEvents.ITEM_SELECTED }
    }
  }

  if (renderable instanceof TabSelectRenderable) {
    if (type === "change") {
      return { kind: "emitter", event: TabSelectRenderableEvents.SELECTION_CHANGED }
    }
    if (type === "select") {
      return { kind: "emitter", event: TabSelectRenderableEvents.ITEM_SELECTED }
    }
  }

  if (renderable instanceof ImageRenderable) {
    const prop = IMAGE_PROPERTY_EVENTS[type]
    if (prop) return { kind: "property", prop }
  }

  if (renderable instanceof VideoRenderable) {
    const prop = VIDEO_PROPERTY_EVENTS[type]
    if (prop) return { kind: "property", prop }
  }

  if (renderable instanceof EmbeddedTerminalRenderable) {
    const prop = EMBEDDED_TERMINAL_PROPERTY_EVENTS[type]
    if (prop) return { kind: "property", prop }
  }

  if (isEditBufferRenderable(renderable) || renderable instanceof EditBufferRenderable) {
    const prop = EDIT_BUFFER_PROPERTY_EVENTS[type]
    if (prop) return { kind: "property", prop }
  }

  if (renderable instanceof Renderable) {
    const prop = RENDERABLE_PROPERTY_EVENTS[type]
    if (prop) return { kind: "property", prop }
  }

  return { kind: "emitter", event: type }
}

export class OpenTUIClassList implements Iterable<string> {
  private readonly classes = new Set<string>()

  public add(...tokens: string[]): void {
    for (const token of tokens) {
      if (token) this.classes.add(token)
    }
  }

  public remove(...tokens: string[]): void {
    for (const token of tokens) {
      this.classes.delete(token)
    }
  }

  public contains(token: string): boolean {
    return this.classes.has(token)
  }

  public toggle(token: string, force?: boolean): boolean {
    if (force === true) {
      this.classes.add(token)
      return true
    }
    if (force === false) {
      this.classes.delete(token)
      return false
    }
    if (this.classes.has(token)) {
      this.classes.delete(token)
      return false
    }
    this.classes.add(token)
    return true
  }

  public get length(): number {
    return this.classes.size
  }

  public [Symbol.iterator](): IterableIterator<string> {
    return this.classes.values()
  }

  public toString(): string {
    return Array.from(this.classes).join(" ")
  }
}

function getMountedRenderable(node: OpenTUINode): BaseRenderable | null {
  if (node instanceof OpenTUIElement) {
    return node.renderable
  }
  if (node instanceof OpenTUITextNode) {
    return node.renderable
  }
  return null
}

export class OpenTUIElement<T extends BaseRenderable | null = BaseRenderable | null>
  extends OpenTUINode
  implements TextNodeParentHost
{
  public readonly nodeType = NODE_TYPE.ELEMENT_NODE
  public readonly localName: string
  public readonly tagName: string
  public readonly nodeName: string
  public readonly namespaceURI: string | null
  public readonly classList = new OpenTUIClassList()

  private _renderable: T
  private _id: string
  private _propCache: Record<string, unknown> = {}
  private _argsCache: Record<string, unknown> = {}
  private _hasBeenMounted = false
  private readonly _attributes = new Map<string, string>()
  private readonly _eventListeners = new Map<string, Map<(...args: unknown[]) => void, EmitterListenerEntry>>()
  private readonly _bridgedProperties = new Map<string, BridgedPropertySlot>()

  constructor(
    ownerDocument: OpenTUIDocument,
    tagName: string,
    renderable: T,
    namespaceURI: string | null = "http://www.w3.org/1999/xhtml",
  ) {
    super(ownerDocument)
    this.localName = tagName
    this.tagName = tagName.toUpperCase()
    this.nodeName = this.tagName
    this.namespaceURI = namespaceURI
    this._renderable = renderable
    this._id = renderable ? renderable.id : ""
  }

  public get renderable(): T {
    return this._renderable
  }

  public get hasBeenMounted(): boolean {
    return this._hasBeenMounted
  }

  public markMounted(): void {
    this._hasBeenMounted = true
  }

  public rebindDocument(targetDocument: OpenTUIDocument): void {
    if (
      this._hasBeenMounted ||
      this._childNodes.length > 0 ||
      this._eventListeners.size > 0 ||
      this._bridgedProperties.size > 0
    ) {
      throw new Error("Cannot move renderables between native scenes")
    }

    const previousRenderable = this._renderable
    if (previousRenderable) {
      this.ownerDocument.cancelPendingDestroy(previousRenderable)
      if (previousRenderable instanceof ImageRenderable) {
        previousRenderable.source = undefined
      }
      if (!(isRenderable(previousRenderable) && previousRenderable.isDestroyed)) {
        previousRenderable.destroyRecursively()
      }
    }

    this.ownerDocument = targetDocument
    const nextRenderable = targetDocument.createBackingRenderable(this.localName, this._id) as T
    this._renderable = nextRenderable

    if (nextRenderable) {
      for (const [key, value] of Object.entries(this._propCache)) {
        if (value !== undefined && key !== "ref") {
          applyRenderableProp(nextRenderable, key, value, undefined)
        }
      }
      if (typeof this._propCache.ref === "function") {
        ;(this._propCache.ref as (el: BaseRenderable) => void)(nextRenderable)
      }
      if (Object.keys(this._argsCache).length > 0) {
        this._argsCache = applyRenderableProps(nextRenderable, {}, this._argsCache)
      }
    }
  }

  public get id(): string {
    return this.renderable ? this.renderable.id : this._id
  }

  public set id(value: string) {
    this._id = String(value ?? "")
    if (this.renderable) {
      this.setProp("id", this._id)
    }
  }

  public get innerHTML(): string {
    return ""
  }

  public set innerHTML(value: string) {
    if (value === "" || value === undefined || value === null) {
      while (this.lastChild) {
        this.removeChild(this.lastChild)
      }
      return
    }
    this.textContent = String(value)
  }

  /**
   * DOM `replaceChildren()`. ember-source >= 7.5 calls this to clear a
   * `renderComponent` target before its first render.
   */
  public replaceChildren(...nodes: Array<OpenTUINode | string>): void {
    while (this.lastChild) {
      this.removeChild(this.lastChild)
    }
    for (const node of nodes) {
      this.appendChild(typeof node === "string" ? this.ownerDocument.createTextNode(node) : node)
    }
  }

  public get textContent(): string {
    let out = ""
    for (const child of this._childNodes) {
      if (child.nodeType === NODE_TYPE.ELEMENT_NODE || child.nodeType === NODE_TYPE.TEXT_NODE) {
        out += child.textContent
      }
    }
    return out
  }

  public set textContent(value: string) {
    while (this.lastChild) {
      this.removeChild(this.lastChild)
    }
    const text = value ?? ""
    if (text !== "") {
      this.appendChild(this.ownerDocument.createTextNode(text))
    }
  }

  public setProp(name: string, value: unknown): void {
    if (!this.renderable) return
    const prev = this._propCache[name]
    if (value === prev) return
    if (name === "ref") {
      this._propCache.ref = value
      if (typeof value === "function") {
        ;(value as (el: BaseRenderable) => void)(this.renderable)
      }
      return
    }
    applyRenderableProp(this.renderable, name, value, prev)
    this._propCache[name] = value
  }

  public applyProps(nextProps: Record<string, unknown>): void {
    if (!this._renderable) return
    this._argsCache = applyRenderableProps(this._renderable, this._argsCache, nextProps)
  }

  public setAttribute(name: string, value: unknown): void {
    const str = value == null ? "" : String(value)
    this._attributes.set(name, str)
    if (name === "class") {
      for (const existing of Array.from(this.classList)) {
        this.classList.remove(existing)
      }
      for (const token of str.split(/\s+/)) {
        if (token) this.classList.add(token)
      }
      return
    }
    if (name === "id") {
      this.id = str
      return
    }
    this.setProp(name, coerceHtmlAttributeValue(name, str))
  }

  public setAttributeNS(_namespace: string | null, name: string, value: unknown): void {
    this.setAttribute(name, value)
  }

  public removeAttribute(name: string): void {
    this._attributes.delete(name)
    if (name === "class") {
      for (const existing of Array.from(this.classList)) {
        this.classList.remove(existing)
      }
      return
    }
    this.setProp(name, undefined)
  }

  public removeAttributeNS(_namespace: string | null, name: string): void {
    this.removeAttribute(name)
  }

  public getAttribute(name: string): string | null {
    return this._attributes.get(name) ?? null
  }

  public hasAttribute(name: string): boolean {
    return this._attributes.has(name)
  }

  public addEventListener(
    type: string,
    listener: (...args: unknown[]) => void,
    options?: AddEventListenerOptions | boolean,
  ): void {
    if (!this.renderable || typeof listener !== "function") return

    const once = typeof options === "object" && options !== null && Boolean(options.once)
    const binding = resolveEventBinding(this.renderable, type)

    if (binding.kind === "property") {
      this._addBridgedPropertyListener(binding.prop, listener, once)
      return
    }

    let byType = this._eventListeners.get(type)
    if (!byType) {
      byType = new Map()
      this._eventListeners.set(type, byType)
    }
    if (byType.has(listener)) return

    const wrapped = (...args: unknown[]) => {
      if (once) {
        this.removeEventListener(type, listener, options)
      }
      listener(...args)
    }

    byType.set(listener, { event: binding.event, wrapped })
    this.renderable.on(binding.event, wrapped)
  }

  public removeEventListener(
    type: string,
    listener: (...args: unknown[]) => void,
    _options?: EventListenerOptions | boolean,
  ): void {
    if (!this.renderable || typeof listener !== "function") return

    const binding = resolveEventBinding(this.renderable, type)
    if (binding.kind === "property") {
      this._removeBridgedPropertyListener(binding.prop, listener)
      return
    }

    const byType = this._eventListeners.get(type)
    const entry = byType?.get(listener)
    if (!entry) return
    byType!.delete(listener)
    if (byType!.size === 0) {
      this._eventListeners.delete(type)
    }
    this.renderable.off(entry.event, entry.wrapped)
  }

  private _addBridgedPropertyListener(prop: string, listener: (...args: unknown[]) => void, once: boolean): void {
    const renderable = this.renderable
    if (!renderable) return

    let slot = this._bridgedProperties.get(prop)
    if (!slot) {
      const listeners = new Map<(...args: unknown[]) => void, BridgedListenerMeta>()
      const dispatcher = (...args: unknown[]) => {
        const snapshot = Array.from(listeners.entries())
        for (const [fn, meta] of snapshot) {
          if (listeners.get(fn) !== meta) continue
          if (meta.once) {
            this._removeBridgedPropertyListener(prop, fn)
          }
          fn(...args)
        }
      }
      slot = { prop, listeners, dispatcher }
      this._bridgedProperties.set(prop, slot)
      ;(renderable as unknown as Record<string, unknown>)[prop] = dispatcher
    }

    if (slot.listeners.has(listener)) return
    slot.listeners.set(listener, { once })
  }

  private _removeBridgedPropertyListener(prop: string, listener: (...args: unknown[]) => void): void {
    const slot = this._bridgedProperties.get(prop)
    if (!slot || !slot.listeners.delete(listener)) return

    if (slot.listeners.size === 0) {
      this._bridgedProperties.delete(prop)
      if (this.renderable) {
        ;(this.renderable as unknown as Record<string, unknown>)[prop] = undefined
      }
    }
  }

  public insertAdjacentHTML(_position: string, _html: string): void {
    // HTML string injection is unused in OpenTUI terminal rendering.
  }

  public insertBefore<C extends OpenTUINode>(newNode: C, refNode: OpenTUINode | null = null): C {
    if (newNode instanceof OpenTUIDocumentFragment) {
      const children = [...newNode.childNodes]
      for (const child of children) {
        this.insertBefore(child, refNode)
      }
      return newNode
    }

    if (refNode !== null && refNode.parentNode !== this) {
      throw new Error(
        "NotFoundError: The node before which the new node is to be inserted is not a child of this node.",
      )
    }

    if (newNode === refNode) {
      return newNode
    }

    if (
      newNode.ownerDocument !== this.ownerDocument &&
      newNode.ownerDocument.renderContext.nativeScene !== this.ownerDocument.renderContext.nativeScene
    ) {
      if (newNode instanceof OpenTUIElement) {
        newNode.rebindDocument(this.ownerDocument)
      } else if (newNode instanceof OpenTUITextNode) {
        newNode.rebindDocument(this.ownerDocument)
      } else {
        newNode.ownerDocument = this.ownerDocument
      }
    }

    if (this.renderable) {
      if (newNode instanceof OpenTUITextNode) {
        if (!isTextContainerRenderable(this.renderable) && /\S/.test(newNode.data)) {
          throw new Error(`Text must be created inside of a <Text> component: ${JSON.stringify(newNode.data)}`)
        }
      } else if (newNode instanceof OpenTUIElement && newNode.renderable) {
        if (isTextNodeRenderable(newNode.renderable) && !isTextContainerRenderable(this.renderable)) {
          throw new Error(`Text must be created inside of a <Text> component: ${newNode.renderable.constructor.name}`)
        }
      }
    }

    const oldParent = newNode.parentNode
    if (oldParent && oldParent !== this && oldParent instanceof OpenTUIElement && oldParent.renderable) {
      const movingRenderable = getMountedRenderable(newNode)
      if (
        movingRenderable &&
        movingRenderable.parent &&
        !(isRenderable(oldParent.renderable) && oldParent.renderable.isDestroyed)
      ) {
        oldParent.renderable.remove(movingRenderable)
      }
    }

    this._insertDomNode(newNode, refNode)
    this.mountChildRenderable(newNode)
    if (newNode instanceof OpenTUIElement || newNode instanceof OpenTUITextNode) {
      newNode.markMounted()
    }
    return newNode
  }

  public appendChild<C extends OpenTUINode>(newNode: C): C {
    return this.insertBefore(newNode, null)
  }

  public removeChild<C extends OpenTUINode>(oldNode: C): C {
    this._removeDomNode(oldNode)

    const childRenderable = getMountedRenderable(oldNode)
    if (childRenderable && this.renderable) {
      const expectedParent = this.renderable instanceof TextRenderable ? this.renderable.textNode : this.renderable
      if (
        childRenderable.parent === expectedParent &&
        !(isRenderable(this.renderable) && this.renderable.isDestroyed)
      ) {
        this.renderable.remove(childRenderable)
      }
      this.ownerDocument.schedulePendingDestroy(childRenderable)
    }

    return oldNode
  }

  public mountChildRenderable(childNode: OpenTUINode): void {
    if (!this.renderable || (isRenderable(this.renderable) && this.renderable.isDestroyed)) return

    let childRenderable: BaseRenderable | null = null
    if (childNode instanceof OpenTUITextNode) {
      if (!isTextContainerRenderable(this.renderable)) {
        // Whitespace-only text inside layout containers remains in the DOM facade for anchoring only.
        return
      }
      childRenderable = childNode.ensureRenderable()
      if (!childRenderable) return
    } else if (childNode instanceof OpenTUIElement) {
      childRenderable = childNode.renderable
      if (!childRenderable) return
    } else {
      // Comments stay strictly in the DOM facade linked list.
      return
    }

    this.ownerDocument.cancelPendingDestroy(childRenderable)

    const expectedParent = this.renderable instanceof TextRenderable ? this.renderable.textNode : this.renderable

    let anchorRenderable: BaseRenderable | null = null
    for (let cursor = childNode.nextSibling; cursor !== null; cursor = cursor.nextSibling) {
      const candidate = getMountedRenderable(cursor)
      if (candidate && candidate !== childRenderable && candidate.parent === expectedParent) {
        anchorRenderable = candidate
        break
      }
    }

    log("Mounting", childRenderable.id, "into", this.renderable.id, "before", anchorRenderable?.id ?? "end")

    if (anchorRenderable) {
      const children =
        this.renderable instanceof TextRenderable
          ? this.renderable.textNode.children
          : isTextNodeRenderable(this.renderable)
            ? this.renderable.children
            : this.renderable.getChildren()
      const anchorIndex = children.indexOf(anchorRenderable as never)
      if (anchorIndex !== -1) {
        ;(this.renderable as BaseRenderable).add(childRenderable as never, anchorIndex)
        return
      }
    }

    ;(this.renderable as BaseRenderable).add(childRenderable as never)
  }
}
