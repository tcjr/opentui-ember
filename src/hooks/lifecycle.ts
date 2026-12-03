import { isDestroyed, isDestroying, registerDestructor } from "@ember/destroyable"
import { run } from "@ember/runloop"
import { tracked } from "@glimmer/tracking"
import {
  getTimelineEngine,
  PasteEvent,
  Selection,
  Timeline,
  type AnimationTickCallback,
  type AnimationTickOptions,
  type CliRenderer,
  type KeyEvent,
  type TimelineOptions,
} from "@opentui/core"
import { getRenderer } from "../runtime/owner.js"

export interface UseKeyboardOptions {
  /** Include release events - callback receives events with eventType: "release". */
  release?: boolean
}

export interface TerminalDimensions {
  readonly width: number
  readonly height: number
}

class ReactiveTerminalDimensions implements TerminalDimensions {
  @tracked private _width: number
  @tracked private _height: number

  constructor(width: number, height: number) {
    this._width = width
    this._height = height
  }

  public get width(): number {
    return this._width
  }

  public get height(): number {
    return this._height
  }

  public update(width: number, height: number): void {
    this._width = width
    this._height = height
  }
}

export function useRenderer(target: object): CliRenderer {
  const renderer = getRenderer(target)
  if (!renderer) {
    throw new Error("No renderer found")
  }
  return renderer
}

export function onResize(target: object, callback: (width: number, height: number) => void): void {
  const renderer = useRenderer(target)
  renderer.on("resize", callback)
  registerDestructor(target, () => {
    renderer.off("resize", callback)
  })
}

export const useOnResize = onResize

export interface AnimationTickHandle {
  setFps(fps: number | undefined): void
  stop(): void
}

function normalizeAnimationFps(fps: number | undefined): number | undefined {
  if (fps === undefined || !Number.isFinite(fps) || fps <= 0) {
    return undefined
  }
  const interval = 1000 / fps
  if (!(interval > 0 && Number.isFinite(interval))) {
    return undefined
  }
  return fps
}

/**
 * Ticks `callback` at `fps` on the renderer's shared animation clock; an undefined, non-finite, or `<= 0` rate pauses
 * it. Wraps tick callbacks in Ember's runloop so tracked updates commit on the tick's own frame.
 */
export function onAnimationTick(
  target: object,
  fps: number | undefined,
  callback: AnimationTickCallback,
  options?: AnimationTickOptions,
): AnimationTickHandle {
  const renderer = useRenderer(target)
  let unsubscribe: (() => void) | null = null
  let currentFps: number | undefined
  let stopped = false

  const wrappedCallback: AnimationTickCallback = (deltaTime, ticks, time) => {
    if (stopped) return
    run(() => {
      callback(deltaTime, ticks, time)
    })
  }

  const setFps = (nextFps: number | undefined): void => {
    if (stopped) return
    const normalized = normalizeAnimationFps(nextFps)
    if (normalized === currentFps) return
    const nextUnsubscribe =
      normalized !== undefined ? renderer.onAnimationTick(normalized, wrappedCallback, options) : null
    if (unsubscribe) {
      unsubscribe()
    }
    unsubscribe = nextUnsubscribe
    currentFps = normalized
  }

  const stop = (): void => {
    if (stopped) return
    stopped = true
    currentFps = undefined
    if (unsubscribe) {
      unsubscribe()
      unsubscribe = null
    }
  }

  if (isDestroying(target) || isDestroyed(target)) {
    stopped = true
    return { setFps, stop }
  }

  registerDestructor(target, stop)
  setFps(fps)

  return { setFps, stop }
}

export const useAnimationTick = onAnimationTick

export function useTerminalDimensions(target: object): TerminalDimensions {
  const renderer = useRenderer(target)
  const dimensions = new ReactiveTerminalDimensions(renderer.width, renderer.height)

  onResize(target, (width, height) => {
    dimensions.update(width, height)
  })

  return dimensions
}

/**
 * Subscribe to keyboard events.
 *
 * By default, only receives press events (including key repeats with `repeated: true`).
 * Use `options.release` to also receive release events.
 */
export function useKeyboard(target: object, callback: (key: KeyEvent) => void, options?: UseKeyboardOptions): void {
  const renderer = useRenderer(target)
  const keyHandler = renderer.keyInput
  const includeRelease = Boolean(options?.release)

  keyHandler.on("keypress", callback)
  if (includeRelease) {
    keyHandler.on("keyrelease", callback)
  }

  registerDestructor(target, () => {
    keyHandler.off("keypress", callback)
    if (includeRelease) {
      keyHandler.off("keyrelease", callback)
    }
  })
}

/**
 * @deprecated renamed to useKeyboard
 */
export const useKeyHandler = useKeyboard

export function usePaste(target: object, callback: (event: PasteEvent) => void): void {
  const renderer = useRenderer(target)
  const keyHandler = renderer.keyInput

  keyHandler.on("paste", callback)
  registerDestructor(target, () => {
    keyHandler.off("paste", callback)
  })
}

export function onFocus(target: object, callback: () => void): void {
  const renderer = useRenderer(target)
  renderer.on("focus", callback)
  registerDestructor(target, () => {
    renderer.off("focus", callback)
  })
}

export const useFocus = onFocus

export function onBlur(target: object, callback: () => void): void {
  const renderer = useRenderer(target)
  renderer.on("blur", callback)
  registerDestructor(target, () => {
    renderer.off("blur", callback)
  })
}

export const useBlur = onBlur

export function useSelectionHandler(target: object, callback: (selection: Selection) => void): void {
  const renderer = useRenderer(target)
  renderer.on("selection", callback)
  registerDestructor(target, () => {
    renderer.off("selection", callback)
  })
}

export function useTimeline(target: object, options: TimelineOptions = {}): Timeline {
  const renderer = useRenderer(target)
  const timelineEngine = getTimelineEngine(renderer)
  const timeline = new Timeline(options)

  if (options.autoplay !== false) {
    timeline.play()
  }
  timelineEngine.register(timeline)

  registerDestructor(target, () => {
    try {
      timeline.pause()
    } finally {
      timelineEngine.unregister(timeline)
    }
  })

  return timeline
}
