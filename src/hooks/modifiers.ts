import { capabilities, on as emberOn, setModifierManager } from "@ember/modifier"
import type { Arguments, ModifierManager } from "@glimmer/interfaces"
import type { ModifierLike } from "@glint/template"
import type { DirectInvokable, ModifierReturn, NamedArgs } from "@glint/template/-private/integration"
import type {
  BaseRenderable,
  CliRenderer,
  ContentChangeEvent,
  CursorChangeEvent,
  EditBufferRenderable,
  EditorTraits,
  EmbeddedTerminalDataSource,
  EmbeddedTerminalRenderable,
  ImageRenderable,
  InputRenderable,
  KeyEvent,
  MouseEvent,
  NativeImage,
  PasteEvent,
  Renderable,
  ScrollBarRenderable,
  SelectOption,
  SelectRenderable,
  SliderRenderable,
  SubmitEvent,
  TabSelectOption,
  TabSelectRenderable,
  TextareaRenderable,
  TextBufferRenderable,
  VideoMetadata,
  VideoRenderable,
} from "@opentui/core"
import { OpenTUIElement } from "../dom/element.js"
import { onResize as registerOnResizeHook } from "./lifecycle.js"

function resolveCliRenderer(element: unknown): CliRenderer | undefined {
  if (!(element instanceof OpenTUIElement)) {
    return undefined
  }
  const ctx = element.ownerDocument?.renderContext as Partial<CliRenderer> | undefined
  if (ctx && typeof ctx.on === "function" && "keyInput" in ctx) {
    return ctx as CliRenderer
  }
  return undefined
}

// ----------------------------------------------------------------------------
// {{ref}} modifier
// ----------------------------------------------------------------------------

type RefCallback<El> =
  El extends OpenTUIElement<infer R>
    ? R extends BaseRenderable
      ? (renderable: R) => void
      : (element: El) => void
    : El extends { renderable: infer R }
      ? R extends BaseRenderable
        ? (renderable: R) => void
        : (element: El) => void
      : (element: El) => void

type RefModifierClass = abstract new <El extends Element = Element>() => InstanceType<
  ModifierLike<{
    Element: El
    Args: {
      Named: {}
      Positional: [callback: RefCallback<El> | undefined]
    }
  }>
>

type RefModifierCall = DirectInvokable<
  <El extends Element>(element: El, callback: RefCallback<El> | undefined) => ModifierReturn
>

export interface RefModifier extends RefModifierClass, RefModifierCall {}

interface RefModifierState {
  element: unknown
  lastCallback: ((value: unknown) => void) | undefined
}

const refModifierManager: ModifierManager<RefModifierState> = {
  capabilities: capabilities("3.22"),
  createModifier(): RefModifierState {
    return { element: undefined, lastCallback: undefined }
  },
  installModifier(state: RefModifierState, element: Element, args: Arguments): void {
    state.element = element
    const callback = args.positional[0]
    if (typeof callback === "function") {
      state.lastCallback = callback as (value: unknown) => void
      const target = element instanceof OpenTUIElement && element.renderable ? element.renderable : element
      state.lastCallback(target)
    }
  },
  updateModifier(state: RefModifierState, args: Arguments): void {
    const callback = args.positional[0]
    if (callback !== state.lastCallback) {
      state.lastCallback = typeof callback === "function" ? (callback as (value: unknown) => void) : undefined
      if (state.lastCallback && state.element) {
        const target =
          state.element instanceof OpenTUIElement && state.element.renderable ? state.element.renderable : state.element
        state.lastCallback(target)
      }
    }
  },
  destroyModifier(state: RefModifierState): void {
    state.lastCallback = undefined
    state.element = undefined
  },
}

const refImpl = {}
setModifierManager(() => refModifierManager, refImpl)
export const ref = refImpl as unknown as RefModifier

// ----------------------------------------------------------------------------
// {{onKey}} modifier
// ----------------------------------------------------------------------------

export interface OnKeyModifierOptions {
  release?: boolean
}

type OnKeyModifierClass = abstract new <El extends Element = Element>() => InstanceType<
  ModifierLike<{
    Element: El
    Args: {
      Named: OnKeyModifierOptions
      Positional: [callback: (key: KeyEvent) => void] | [keyName: string, callback: (key: KeyEvent) => void]
    }
  }>
>

type OnKeyModifierCall = DirectInvokable<{
  <El extends Element>(
    element: El,
    callback: (key: KeyEvent) => void,
    options?: NamedArgs<OnKeyModifierOptions>,
  ): ModifierReturn
  <El extends Element>(
    element: El,
    keyName: string,
    callback: (key: KeyEvent) => void,
    options?: NamedArgs<OnKeyModifierOptions>,
  ): ModifierReturn
}>

export interface OnKeyModifier extends OnKeyModifierClass, OnKeyModifierCall {}

interface OnKeyModifierState {
  renderer: CliRenderer | undefined
  listener: ((key: KeyEvent) => void) | undefined
  includeRelease: boolean
}

function bindKeyListener(state: OnKeyModifierState, renderer: CliRenderer, args: Arguments): void {
  const first = args.positional[0]
  const second = args.positional[1]
  const keyName = typeof first === "string" ? first : undefined
  const callback = (typeof first === "function" ? first : typeof second === "function" ? second : undefined) as
    | ((key: KeyEvent) => void)
    | undefined

  if (!callback) return

  const listener = keyName
    ? (event: KeyEvent) => {
        if (event.name === keyName) {
          callback(event)
        }
      }
    : callback

  const includeRelease = Boolean(args.named.release)
  renderer.keyInput.on("keypress", listener)
  if (includeRelease) {
    renderer.keyInput.on("keyrelease", listener)
  }

  state.listener = listener
  state.includeRelease = includeRelease
}

function attachKeyListener(state: OnKeyModifierState, element: unknown, args: Arguments): void {
  const renderer = resolveCliRenderer(element)
  if (!renderer) return

  state.renderer = renderer
  bindKeyListener(state, renderer, args)
}

function detachKeyListener(state: OnKeyModifierState): void {
  if (!state.renderer || !state.listener) return
  state.renderer.keyInput.off("keypress", state.listener)
  if (state.includeRelease) {
    state.renderer.keyInput.off("keyrelease", state.listener)
  }
  state.listener = undefined
  state.includeRelease = false
}

const onKeyModifierManager: ModifierManager<OnKeyModifierState> = {
  capabilities: capabilities("3.22"),
  createModifier(): OnKeyModifierState {
    return { renderer: undefined, listener: undefined, includeRelease: false }
  },
  installModifier(state: OnKeyModifierState, element: Element, args: Arguments): void {
    attachKeyListener(state, element, args)
  },
  updateModifier(state: OnKeyModifierState, args: Arguments): void {
    const renderer = state.renderer
    detachKeyListener(state)
    if (renderer) {
      bindKeyListener(state, renderer, args)
    }
  },
  destroyModifier(state: OnKeyModifierState): void {
    detachKeyListener(state)
    state.renderer = undefined
  },
}

const onKeyImpl = {}
setModifierManager(() => onKeyModifierManager, onKeyImpl)
export const onKey = onKeyImpl as unknown as OnKeyModifier

// ----------------------------------------------------------------------------
// {{onResize}} hybrid hook + template modifier
// ----------------------------------------------------------------------------

export interface OnResizeModifierOptions {
  scope?: "renderer" | "element"
}

export type OnResizeHookAndModifier = ((target: object, callback: (width: number, height: number) => void) => void) &
  DirectInvokable<
    <El extends Element>(
      element: El,
      callback: (width: number, height: number) => void,
      options?: NamedArgs<OnResizeModifierOptions>,
    ) => ModifierReturn
  >

interface OnResizeModifierState {
  element: unknown
  cleanup: (() => void) | undefined
}

function attachResizeListener(state: OnResizeModifierState, element: unknown, args: Arguments): void {
  const callback = args.positional[0]
  if (typeof callback !== "function") return
  const cb = callback as (width: number, height: number) => void
  const scope = args.named.scope === "element" ? "element" : "renderer"

  if (scope === "element" && element instanceof OpenTUIElement && element.renderable) {
    const renderable = element.renderable as BaseRenderable & { width?: number; height?: number }
    const listener = () => {
      cb(renderable.width ?? 0, renderable.height ?? 0)
    }
    renderable.on("resize", listener)
    state.cleanup = () => {
      renderable.off("resize", listener)
    }
    return
  }

  const renderer = resolveCliRenderer(element)
  if (!renderer) return
  renderer.on("resize", cb)
  state.cleanup = () => {
    renderer.off("resize", cb)
  }
}

const onResizeModifierManager: ModifierManager<OnResizeModifierState> = {
  capabilities: capabilities("3.22"),
  createModifier(): OnResizeModifierState {
    return { element: undefined, cleanup: undefined }
  },
  installModifier(state: OnResizeModifierState, element: Element, args: Arguments): void {
    state.element = element
    attachResizeListener(state, element, args)
  },
  updateModifier(state: OnResizeModifierState, args: Arguments): void {
    state.cleanup?.()
    state.cleanup = undefined
    attachResizeListener(state, state.element, args)
  },
  destroyModifier(state: OnResizeModifierState): void {
    state.cleanup?.()
    state.cleanup = undefined
    state.element = undefined
  },
}

const onResizeFn = function onResize(target: object, callback: (width: number, height: number) => void): void {
  registerOnResizeHook(target, callback)
}
setModifierManager(() => onResizeModifierManager, onResizeFn)

export const onResize = onResizeFn as OnResizeHookAndModifier

// ----------------------------------------------------------------------------
// {{on}} typed renderable event modifier
// ----------------------------------------------------------------------------

export interface OnModifierOptions {
  once?: boolean
}

export interface RenderableEventMap {
  // Core EventEmitter events
  focused: []
  blurred: []
  destroyed: []
  "layout-changed": []
  resized: [size: { width: number; height: number }]
  resize: []
  // Bridged Renderable property events
  mouse: [event: MouseEvent]
  mousedown: [event: MouseEvent]
  mouseup: [event: MouseEvent]
  mousemove: [event: MouseEvent]
  mousedrag: [event: MouseEvent]
  mousedragend: [event: MouseEvent]
  mousedrop: [event: MouseEvent]
  mouseover: [event: MouseEvent]
  mouseout: [event: MouseEvent]
  mousescroll: [event: MouseEvent]
  keydown: [event: KeyEvent]
  paste: [event: PasteEvent]
  "size-change": []
  "lifecycle-pass": []
}

export interface TextBufferRenderableEventMap {
  "line-info-change": []
}

export interface EditBufferRenderableEventMap {
  "line-info-change": []
  "traits-changed": [value: EditorTraits, prev: EditorTraits]
  "content-change": [event: ContentChangeEvent]
  "cursor-change": [event: CursorChangeEvent]
}

export interface TextareaRenderableEventMap {
  submit: [event: SubmitEvent]
}

export interface InputRenderableEventMap {
  input: [value: string]
  change: [value: string]
  submit: [value: string]
  enter: [value: string]
}

export interface SelectRenderableEventMap {
  change: [index: number, option: SelectOption | null]
  select: [index: number, option: SelectOption | null]
  selectionChanged: [index: number, option: SelectOption | null]
  itemSelected: [index: number, option: SelectOption | null]
}

export interface TabSelectRenderableEventMap {
  change: [index: number, option: TabSelectOption | null]
  select: [index: number, option: TabSelectOption | null]
  selectionChanged: [index: number, option: TabSelectOption | null]
  itemSelected: [index: number, option: TabSelectOption | null]
}

export interface ImageRenderableEventMap {
  load: [image: NativeImage]
  error: [error: unknown]
}

export interface VideoRenderableEventMap {
  ready: [metadata: VideoMetadata]
  error: [error: Error]
  end: []
  play: []
  pause: []
  seek: [time: number]
  timeupdate: [time: number]
}

export interface SliderRenderableEventMap {
  change: [event: { value: number }]
}

export interface ScrollBarRenderableEventMap {
  change: [event: { position: number }]
}

export interface EmbeddedTerminalRenderableEventMap {
  data: [data: Uint8Array, source: EmbeddedTerminalDataSource]
  "terminal-resize": [cols: number, rows: number]
  "screen-change": []
}

export type OpenTUIEventMapForRenderable<TRenderable> = (TRenderable extends Renderable ? RenderableEventMap : {}) &
  (TRenderable extends TextBufferRenderable ? TextBufferRenderableEventMap : {}) &
  (TRenderable extends EditBufferRenderable ? EditBufferRenderableEventMap : {}) &
  (TRenderable extends InputRenderable
    ? InputRenderableEventMap
    : TRenderable extends TextareaRenderable
      ? TextareaRenderableEventMap
      : {}) &
  (TRenderable extends SelectRenderable ? SelectRenderableEventMap : {}) &
  (TRenderable extends TabSelectRenderable ? TabSelectRenderableEventMap : {}) &
  (TRenderable extends ImageRenderable ? ImageRenderableEventMap : {}) &
  (TRenderable extends VideoRenderable ? VideoRenderableEventMap : {}) &
  (TRenderable extends SliderRenderable ? SliderRenderableEventMap : {}) &
  (TRenderable extends ScrollBarRenderable ? ScrollBarRenderableEventMap : {}) &
  (TRenderable extends EmbeddedTerminalRenderable ? EmbeddedTerminalRenderableEventMap : {})

type ExtractElementRenderable<El> =
  El extends OpenTUIElement<infer R> ? Exclude<R, null> : El extends { renderable: infer R } ? Exclude<R, null> : never

export type OpenTUIEventMapForElement<El> = [ExtractElementRenderable<El>] extends [never]
  ? {}
  : OpenTUIEventMapForRenderable<ExtractElementRenderable<El>>

export type OpenTUIEventName<El> = (keyof OpenTUIEventMapForElement<El> & string) | (string & {})

export type OpenTUIEventHandler<El, Name extends string> = Name extends keyof OpenTUIEventMapForElement<El>
  ? OpenTUIEventMapForElement<El>[Name] extends unknown[]
    ? (...args: OpenTUIEventMapForElement<El>[Name]) => void
    : (...args: any[]) => void
  : (...args: any[]) => void

type OpenTUIOnModifierClass = abstract new <
  El extends Element = Element,
  Name extends OpenTUIEventName<El> = OpenTUIEventName<El>,
>() => InstanceType<
  ModifierLike<{
    Element: El
    Args: {
      Named: OnModifierOptions
      Positional: [name: Name, callback: OpenTUIEventHandler<El, Name>]
    }
  }>
>

type OpenTUIOnModifierCall = DirectInvokable<
  <El extends Element, Name extends OpenTUIEventName<El>>(
    element: El,
    name: Name,
    callback: OpenTUIEventHandler<El, Name>,
    options?: NamedArgs<OnModifierOptions>,
  ) => ModifierReturn
>

export interface OpenTUIOnModifier extends OpenTUIOnModifierClass, OpenTUIOnModifierCall {}

export const on = emberOn as unknown as OpenTUIOnModifier
