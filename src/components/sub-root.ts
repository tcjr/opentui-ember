import Component from "@glimmer/component"
import { getComponentTemplate, setComponentTemplate } from "@ember/component"
import { associateDestroyableChild, destroy, registerDestructor } from "@ember/destroyable"
import { CustomComponentManager, CustomModifierManager, hasInternalComponentManager } from "@glimmer/manager"
import type Owner from "@ember/owner"
import { type Factory, type FullName, getOwner, type RegisterOptions } from "@ember/owner"
import { renderComponent } from "@ember/renderer"
import { _backburner, scheduleOnce } from "@ember/runloop"
import { precompileTemplate } from "@ember/template-compilation"
import { isTracking, resetTracking } from "@glimmer/validator"
import type { CliRenderer, RenderContext } from "@opentui/core"
import { OpenTUIDocumentFragment } from "../dom/fragment.js"
import type { OpenTUIComment } from "../dom/comment.js"
import type { OpenTUIDocument } from "../dom/document.js"
import { OpenTUIElement } from "../dom/element.js"
import type { OpenTUINode } from "../dom/node.js"
import type { EmberComponent } from "../runtime/mount.js"
import * as ownerRuntime from "../runtime/owner.js"
import { getRenderContext, getRenderer, OpenTUIOwner } from "../runtime/owner.js"

const EMPTY_ARGS: Record<string, unknown> = {}

const ACTIVE_RENDER_COLLECTORS = new WeakMap<object, Set<object>>()
const REGISTERED_DESTROYABLE_COMPONENTS = new WeakSet<object>()
const REACTIVE_ERROR_HANDLERS = new WeakMap<object, (error: unknown) => void>()

let hooksInstalled = false
let backburnerHookInstalled = false
let revalidateHookInstalled = false

interface ComponentBucketLike {
  component?: object
  delegate?: { destroyComponent?: (component: object) => void }
}

interface RendererStateLike {
  owner?: object
  revalidate?: (renderer: unknown) => void
}

interface BackburnerQueueLike {
  _queue?: unknown[]
  targetQueues?: WeakMap<object, Map<unknown, number>>
}

function ensureDestroyableTrackingHooks(): void {
  if (hooksInstalled) {
    return
  }
  hooksInstalled = true

  const componentProto = CustomComponentManager.prototype as unknown as {
    create: (owner: unknown, definition: unknown, vmArgs: unknown) => unknown
    getDestroyable: (bucket: unknown) => object | null
  }
  const origCompCreate = componentProto.create
  componentProto.create = function (owner: unknown, definition: unknown, vmArgs: unknown) {
    const bucket = origCompCreate.call(this, owner, definition, vmArgs)
    const collector = owner && typeof owner === "object" ? ACTIVE_RENDER_COLLECTORS.get(owner) : undefined
    if (collector && bucket && typeof bucket === "object") {
      collector.add(bucket as object)
    }
    return bucket
  }

  const origGetDestroyable = componentProto.getDestroyable
  componentProto.getDestroyable = function (bucket: unknown) {
    const destroyable = origGetDestroyable.call(this, bucket)
    if (destroyable && typeof destroyable === "object") {
      REGISTERED_DESTROYABLE_COMPONENTS.add(destroyable)
    }
    if (bucket && typeof bucket === "object") {
      REGISTERED_DESTROYABLE_COMPONENTS.add(bucket as object)
    }
    return destroyable
  }

  const modifierProto = CustomModifierManager.prototype as unknown as {
    create: (owner: unknown, element: unknown, definition: unknown, capturedArgs: unknown) => unknown
  }
  const origModCreate = modifierProto.create
  modifierProto.create = function (owner: unknown, element: unknown, definition: unknown, capturedArgs: unknown) {
    const state = origModCreate.call(this, owner, element, definition, capturedArgs)
    const collector = owner && typeof owner === "object" ? ACTIVE_RENDER_COLLECTORS.get(owner) : undefined
    if (collector && state && typeof state === "object") {
      collector.add(state as object)
    }
    return state
  }
}

function installRevalidateWrapper(state: RendererStateLike, renderQueue?: BackburnerQueueLike): void {
  const proto = Object.getPrototypeOf(state) as RendererStateLike | null
  const targetProto = proto && typeof proto.revalidate === "function" ? proto : state
  const origRevalidate = targetProto.revalidate
  if (typeof origRevalidate !== "function") {
    return
  }

  if (!revalidateHookInstalled) {
    revalidateHookInstalled = true
    const wrappedRevalidate = function (this: RendererStateLike, renderer: unknown) {
      const handler = this.owner ? REACTIVE_ERROR_HANDLERS.get(this.owner) : undefined
      if (!handler) {
        return origRevalidate.call(this, renderer)
      }
      const wasTracking = isTracking()
      try {
        return origRevalidate.call(this, renderer)
      } catch (error) {
        if (!wasTracking) {
          resetTracking()
        }
        handler(error)
        return undefined
      }
    }
    targetProto.revalidate = wrappedRevalidate
    ;(wrappedRevalidate as unknown as { __opentuiOrig?: unknown }).__opentuiOrig = origRevalidate
  }

  const currentRevalidate = targetProto.revalidate
  const rawOrig = (currentRevalidate as unknown as { __opentuiOrig?: unknown }).__opentuiOrig
  const queue = renderQueue?._queue
  if (Array.isArray(queue) && currentRevalidate && rawOrig) {
    for (let i = 0; i < queue.length; i += 4) {
      if (queue[i + 1] === rawOrig) {
        queue[i + 1] = currentRevalidate
        const target = queue[i]
        if (target && typeof target === "object") {
          const map = renderQueue?.targetQueues?.get(target)
          const idx = map?.get(rawOrig)
          if (map && idx !== undefined) {
            map.delete(rawOrig)
            map.set(currentRevalidate, idx)
          }
        }
      }
    }
  }
}

function ensureReactiveErrorHook(): void {
  if (backburnerHookInstalled) {
    return
  }
  backburnerHookInstalled = true

  _backburner.on("begin", (current: unknown) => {
    const instance = current as { queues?: { render?: BackburnerQueueLike } } | null | undefined
    const renderQueue = instance?.queues?.render
    const queue = renderQueue?._queue
    if (!Array.isArray(queue) || queue.length === 0) {
      return
    }
    for (let i = 0; i < queue.length; i += 4) {
      const target = queue[i]
      if (
        target &&
        typeof target === "object" &&
        "owner" in target &&
        typeof (target as RendererStateLike).revalidate === "function"
      ) {
        installRevalidateWrapper(target as RendererStateLike, renderQueue)
        break
      }
    }
  })
}

export function renderIsolatedComponent(
  component: EmberComponent,
  options: Parameters<typeof renderComponent>[1] & { owner: object },
): { destroy(): void } {
  ensureDestroyableTrackingHooks()
  const collector = new Set<object>()
  ACTIVE_RENDER_COLLECTORS.set(options.owner, collector)
  const wasTracking = isTracking()
  try {
    return renderComponent(component, options)
  } catch (error) {
    if (!wasTracking) {
      resetTracking()
    }
    for (const item of collector) {
      const candidate = item as ComponentBucketLike
      if (!REGISTERED_DESTROYABLE_COMPONENTS.has(item) && candidate.component && candidate.delegate?.destroyComponent) {
        const comp = candidate.component
        const destroyComponent = candidate.delegate.destroyComponent.bind(candidate.delegate)
        registerDestructor(item, () => {
          destroyComponent(comp)
        })
      }
      associateDestroyableChild(options.owner, item)
    }
    throw error
  } finally {
    ACTIVE_RENDER_COLLECTORS.delete(options.owner)
  }
}

export function normalizeError(error: unknown): Error {
  if (error instanceof Error) {
    return error
  }
  if (typeof error === "string") {
    return new Error(error)
  }
  return new Error(String(error))
}

export function isEmberComponent(value: unknown): value is EmberComponent {
  if (value === null || value === undefined) {
    return false
  }
  if (typeof value !== "object" && typeof value !== "function") {
    return false
  }
  if (hasInternalComponentManager(value)) {
    return true
  }
  if (getComponentTemplate(value)) {
    return true
  }
  if (typeof value === "function" && value.prototype instanceof Component) {
    return true
  }
  return false
}

function lookupOwnerDocument(target: object): OpenTUIDocument | undefined {
  const getDocument = (ownerRuntime as { getDocument?: (target: object) => OpenTUIDocument | undefined }).getDocument
  return getDocument?.(target)
}

export class SubRootOwner extends OpenTUIOwner {
  private readonly parentOwner: Owner | undefined

  constructor(renderer: CliRenderer, renderContext: RenderContext, parentOwner?: Owner, doc?: OpenTUIDocument) {
    super(renderer, renderContext)
    this.parentOwner = parentOwner
    const resolvedDoc = doc ?? (parentOwner ? lookupOwnerDocument(parentOwner) : undefined)
    if (resolvedDoc && !(this as { document?: OpenTUIDocument }).document) {
      Object.defineProperty(this, "document", { value: resolvedDoc, enumerable: true, configurable: true })
    }
  }

  public override hasRegistration(fullName: FullName): boolean {
    if (super.hasRegistration(fullName)) {
      return true
    }
    const parent = this.parentOwner as Partial<OpenTUIOwner> | undefined
    return parent?.hasRegistration?.(fullName) ?? false
  }

  public override factoryFor<Type extends string, Name extends string>(fullName: FullName<Type, Name>): any {
    return super.factoryFor(fullName) ?? this.parentOwner?.factoryFor(fullName)
  }

  public override lookup(fullName: FullName): any {
    if (super.hasRegistration(fullName)) {
      return super.lookup(fullName)
    }
    return this.parentOwner?.lookup(fullName)
  }

  public override register(fullName: FullName, factory: Factory<object> | object, options: RegisterOptions = {}): void {
    super.register(fullName, factory, options)
  }
}

export interface SubRootMountArgs {
  component: EmberComponent
  args?: Record<string, unknown>
  attempt?: number
  configureOwner?: (owner: OpenTUIOwner) => void
  onError?: (error: Error) => void
  shouldMount?: () => boolean
  deferMount?: boolean
}

const subRootTemplate = precompileTemplate(`{{this.startAnchor}}{{this.endAnchor}}{{this.mountTrigger}}`, {
  strictMode: true,
})

export class SubRootMount extends Component<{ Args: SubRootMountArgs }> {
  private _startAnchor: OpenTUIComment | null = null
  private _endAnchor: OpenTUIComment | null = null
  private ownerDoc: OpenTUIDocument | null = null
  private subOwner: SubRootOwner | null = null
  private subResult: { destroy(): void } | null = null
  private subParentNode: OpenTUIElement | null = null
  private trackedNodes: OpenTUINode[] = []
  private mountedComponent: EmberComponent | null = null
  private mountedAttempt: number | undefined = undefined
  private mountedArgKeys = new Set<string>()
  private failedState: { component: EmberComponent; attempt: number | undefined } | null = null

  constructor(owner: Owner, args: SubRootMountArgs) {
    super(owner, args)
    registerDestructor(this, () => {
      this.cleanup()
    })
  }

  public override willDestroy(): void {
    super.willDestroy()
    this.cleanup()
  }

  private getDocumentFromOwner(): OpenTUIDocument | undefined {
    const ownerDoc = lookupOwnerDocument(this)
    if (ownerDoc) {
      this.ownerDoc = ownerDoc
      return ownerDoc
    }
    const startParent = this._startAnchor?.parentNode
    if (startParent) {
      return startParent.ownerDocument
    }
    const endParent = this._endAnchor?.parentNode
    if (endParent) {
      return endParent.ownerDocument
    }
    return this._startAnchor?.ownerDocument ?? this._endAnchor?.ownerDocument ?? this.ownerDoc ?? undefined
  }

  private resolveAnchorDocument(fallbackAnchor?: OpenTUIComment | null): OpenTUIDocument {
    const doc =
      lookupOwnerDocument(this) ??
      fallbackAnchor?.ownerDocument ??
      this.ownerDoc ??
      (globalThis as unknown as { document?: OpenTUIDocument }).document
    if (!doc || typeof doc.createComment !== "function") {
      throw new Error("[OpenTUI/Ember] OpenTUIDocument is required to mount SubRootMount")
    }
    this.ownerDoc = doc
    return doc
  }

  public get startAnchor(): OpenTUIComment {
    if (!this._startAnchor) {
      const doc = this.resolveAnchorDocument(this._endAnchor)
      this._startAnchor = doc.createComment("opentui-subroot-start")
    }
    return this._startAnchor
  }

  public get endAnchor(): OpenTUIComment {
    if (!this._endAnchor) {
      const doc = this.resolveAnchorDocument(this._startAnchor)
      this._endAnchor = doc.createComment("opentui-subroot-end")
    }
    return this._endAnchor
  }

  private clearBetweenAnchors(): void {
    const start = this._startAnchor
    const end = this._endAnchor
    const parent = end?.parentNode
    if (!start || !end || !(parent instanceof OpenTUIElement)) {
      return
    }

    let cursor: OpenTUINode | null = start.nextSibling
    while (cursor && cursor !== end) {
      const next = cursor.nextSibling
      if (cursor.parentNode === parent) {
        parent.removeChild(cursor)
      }
      cursor = next
    }
  }

  private cleanup(): void {
    const result = this.subResult
    const owner = this.subOwner
    const doc = this.getDocumentFromOwner()
    const nodes = this.trackedNodes

    this.subResult = null
    this.subOwner = null
    this.subParentNode = null
    this.trackedNodes = []
    this.mountedComponent = null
    this.mountedAttempt = undefined
    this.mountedArgKeys.clear()

    if (owner) {
      REACTIVE_ERROR_HANDLERS.delete(owner)
    }

    this.clearBetweenAnchors()

    // Whether detached by an outer {{#if}} clear or by clearBetweenAnchors() above,
    // restore the direct sibling chain across this sub-root's tracked nodes so Glimmer's
    // clear(subBounds) walks first..last cleanly during scheduled destruction.
    if (result && nodes.length > 1) {
      for (let i = 0; i < nodes.length - 1; i++) {
        nodes[i]!._nextSibling = nodes[i + 1]!
      }
    }

    if (result) {
      result.destroy()
    }
    if (owner) {
      destroy(owner)
    }

    doc?.flushPendingDestroys()
  }

  private handleReactiveError = (error: unknown): void => {
    if (this.isDestroyed || this.isDestroying) {
      return
    }
    const failedComp = this.mountedComponent ?? this.args.component
    const failedAttempt = this.mountedAttempt ?? this.args.attempt
    this.failedState = { component: failedComp, attempt: failedAttempt }
    this.cleanup()
    this.args.onError?.(normalizeError(error))
  }

  private scheduleDeferredMount = (): void => {
    if (this.isDestroyed || this.isDestroying) {
      return
    }
    if (this.args.shouldMount && !this.args.shouldMount()) {
      return
    }
    scheduleOnce("actions", this, this.scheduleMountAfterRender)
  }

  private scheduleMountAfterRender = (): void => {
    if (this.isDestroyed || this.isDestroying) {
      return
    }
    scheduleOnce("afterRender", this, this.performMount)
  }

  private isFailedFor(component: EmberComponent, attempt: number | undefined): boolean {
    return this.failedState !== null && this.failedState.component === component && this.failedState.attempt === attempt
  }

  private performMount = (): void => {
    if (this.isDestroyed || this.isDestroying) {
      return
    }
    if (this.args.shouldMount && !this.args.shouldMount()) {
      return
    }

    const targetComponent = this.args.component
    const attempt = this.args.attempt
    const nextArgs = this.args.args ?? EMPTY_ARGS
    const nextKeys = Object.keys(nextArgs)

    let hasNewArgKey = false
    for (const key of nextKeys) {
      if (!this.mountedArgKeys.has(key)) {
        hasNewArgKey = true
        break
      }
    }

    if (
      !this.isFailedFor(targetComponent, attempt) &&
      this.subResult &&
      this.mountedComponent === targetComponent &&
      this.mountedAttempt === attempt &&
      !hasNewArgKey
    ) {
      return
    }

    if (this.isFailedFor(targetComponent, attempt)) {
      return
    }

    this.failedState = null
    this.cleanup()

    const endAnchor = this._endAnchor
    const parentNode = endAnchor?.parentNode
    if (!endAnchor || !(parentNode instanceof OpenTUIElement)) {
      return
    }

    const doc = parentNode.ownerDocument
    this.ownerDoc = doc
    const parentOwner = getOwner(this)
    const renderer = getRenderer(this)
    const renderContext = getRenderContext(this) ?? doc.renderContext
    if (!renderer) {
      return
    }

    ensureReactiveErrorHook()
    const subOwner = new SubRootOwner(renderer, renderContext, parentOwner, doc)
    this.args.configureOwner?.(subOwner)
    if (this.args.onError) {
      REACTIVE_ERROR_HANDLERS.set(subOwner, this.handleReactiveError)
    }

    const reactiveArgs = new Proxy(EMPTY_ARGS, {
      ownKeys: () => Object.keys(this.args.args ?? EMPTY_ARGS),
      has: (_target, prop) => {
        const record = this.args.args ?? EMPTY_ARGS
        return prop in record
      },
      get: (_target, prop) => {
        if (typeof prop !== "string") return undefined
        const record = this.args.args ?? EMPTY_ARGS
        return record[prop]
      },
      getOwnPropertyDescriptor: () => ({
        enumerable: true,
        configurable: true,
      }),
    })

    this.subOwner = subOwner
    this.subParentNode = parentNode
    this.trackedNodes = []
    this.mountedComponent = targetComponent
    this.mountedAttempt = attempt
    this.mountedArgKeys = new Set(nextKeys)

    const trackedNodes = this.trackedNodes
    const proxyIntoElement = {
      get nodeType() {
        return parentNode.nodeType
      },
      get nodeName() {
        return parentNode.nodeName
      },
      get ownerDocument() {
        return parentNode.ownerDocument
      },
      insertBefore(newNode: OpenTUINode, refNode: OpenTUINode | null = null): OpenTUINode {
        const insertedList = newNode instanceof OpenTUIDocumentFragment ? [...newNode.childNodes] : [newNode]
        const anchorRef = refNode ?? (endAnchor.parentNode === parentNode ? endAnchor : null)
        parentNode.insertBefore(newNode, anchorRef)
        for (const item of insertedList) {
          const existingIdx = trackedNodes.indexOf(item)
          if (existingIdx !== -1) {
            trackedNodes.splice(existingIdx, 1)
          }
          if (refNode) {
            const refIdx = trackedNodes.indexOf(refNode)
            if (refIdx !== -1) {
              trackedNodes.splice(refIdx, 0, item)
              continue
            }
          }
          trackedNodes.push(item)
        }
        return newNode
      },
      appendChild(newNode: OpenTUINode): OpenTUINode {
        return this.insertBefore(newNode, null)
      },
      removeChild(child: OpenTUINode): OpenTUINode {
        const idx = trackedNodes.indexOf(child)
        if (idx !== -1) {
          trackedNodes.splice(idx, 1)
        }
        if (child.parentNode === parentNode) {
          return parentNode.removeChild(child)
        }
        child._previousSibling = null
        child._nextSibling = null
        return child
      },
    }

    try {
      this.subResult = renderIsolatedComponent(targetComponent, {
        into: {
          element: proxyIntoElement as unknown as Element,
          nextSibling: null,
        } as unknown as Element,
        owner: subOwner,
        env: { document: doc },
        args: reactiveArgs,
      })
    } catch (error) {
      REACTIVE_ERROR_HANDLERS.delete(subOwner)
      this.failedState = { component: targetComponent, attempt }
      this.subResult = null
      this.subOwner = null
      this.subParentNode = null
      this.trackedNodes = []
      this.mountedComponent = null
      this.mountedAttempt = undefined
      this.mountedArgKeys.clear()
      destroy(subOwner)
      this.clearBetweenAnchors()
      doc.flushPendingDestroys()

      this.args.onError?.(normalizeError(error))
    }
  }

  public get mountTrigger(): null {
    const targetComponent = this.args.component
    const attempt = this.args.attempt
    const nextArgs = this.args.args ?? EMPTY_ARGS
    const nextKeys = Object.keys(nextArgs)

    let hasNewArgKey = false
    for (const key of nextKeys) {
      if (!this.mountedArgKeys.has(key)) {
        hasNewArgKey = true
        break
      }
    }

    if (
      !this.isFailedFor(targetComponent, attempt) &&
      this.subResult &&
      this.mountedComponent === targetComponent &&
      this.mountedAttempt === attempt &&
      !hasNewArgKey
    ) {
      return null
    }

    if (this.args.deferMount && !this.subResult && !this.isFailedFor(targetComponent, attempt)) {
      scheduleOnce("afterRender", this, this.scheduleDeferredMount)
    } else {
      scheduleOnce("afterRender", this, this.performMount)
    }
    return null
  }

  static {
    setComponentTemplate(subRootTemplate, this)
  }
}
