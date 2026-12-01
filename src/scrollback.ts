import { destroy } from "@ember/destroyable"
import { run } from "@ember/runloop"
import { tracked } from "@glimmer/tracking"
import {
  BoxRenderable,
  type CliRenderer,
  type Renderable,
  type ScrollbackRenderContext,
  type ScrollbackSnapshot,
  type ScrollbackWriter,
} from "@opentui/core"
import { isEmberComponent, renderIsolatedComponent } from "./components/sub-root.js"
import { OpenTUIDocument } from "./dom/document.js"
import { OpenTUIElement } from "./dom/element.js"
import { installDOMShims } from "./dom/shims.js"
import type { EmberComponent } from "./runtime/mount.js"
import { OpenTUIOwner } from "./runtime/owner.js"

interface SnapshotRendererBinding {
  renderer: CliRenderer
  getHeight: () => number
  setHeight: (height: number) => void
}

let emberScrollbackRootCounter = 0
const MAX_AUTO_HEIGHT_PASSES = 4

export interface EmberScrollbackWriterOptions {
  width?: number
  height?: number
  rowColumns?: number
  startOnNewLine?: boolean
  trailingNewline?: boolean
  args?: Record<string, unknown>
}

export type EmberScrollbackTarget = EmberComponent | ((ctx: ScrollbackRenderContext) => EmberComponent)

class SnapshotDimensions {
  @tracked public width: number
  @tracked public height: number

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
  }
}

function normalizeSnapshotDimension(value: number | undefined, axis: "width" | "height"): number | undefined {
  if (value === undefined) {
    return undefined
  }

  if (!Number.isFinite(value)) {
    throw new Error(`createScrollbackWriter requires a finite ${axis}`)
  }

  return Math.max(1, Math.trunc(value))
}

function createSnapshotRendererValue(
  renderContext: ScrollbackRenderContext["renderContext"],
  width: number,
  height: number,
  firstLineOffset: number,
): SnapshotRendererBinding {
  const dimensions = new SnapshotDimensions(width, height)
  const renderer = Object.create(renderContext) as CliRenderer
  let offset = firstLineOffset

  Object.defineProperties(renderer, {
    width: {
      get: () => dimensions.width,
      enumerable: true,
      configurable: true,
    },
    height: {
      get: () => dimensions.height,
      enumerable: true,
      configurable: true,
    },
    claimFirstLineOffset: {
      value: () => {
        const out = offset
        offset = 0
        return out
      },
      enumerable: true,
      configurable: true,
    },
  })

  return {
    renderer,
    getHeight: () => dimensions.height,
    setHeight(nextHeight: number): void {
      run(() => {
        dimensions.height = nextHeight
        renderer.emit("resize", dimensions.width, nextHeight)
      })
    },
  }
}

function clearLifecyclePasses(renderContext: ScrollbackRenderContext["renderContext"]): void {
  for (const renderable of [...renderContext.getLifecyclePasses()]) {
    renderContext.unregisterLifecyclePass(renderable)
  }
}

function resolveSnapshotHeight(
  renderContext: ScrollbackRenderContext["renderContext"],
  root: Renderable,
  snapshotRenderer: SnapshotRendererBinding,
): number {
  for (let pass = 0; pass < MAX_AUTO_HEIGHT_PASSES; pass++) {
    const measuredHeight = renderContext.nativeScene!.measureSnapshot(root)

    if (measuredHeight === snapshotRenderer.getHeight()) {
      clearLifecyclePasses(renderContext)
      return measuredHeight
    }

    snapshotRenderer.setHeight(measuredHeight)
  }

  // Give up on converging the synthetic height and let the final render rerun
  // lifecycle passes against the last consistent tree state.
  return renderContext.nativeScene!.measureSnapshot(root)
}

export function createScrollbackWriter(
  target: EmberScrollbackTarget,
  options: EmberScrollbackWriterOptions = {},
): ScrollbackWriter {
  return (ctx: ScrollbackRenderContext): ScrollbackSnapshot => {
    const width = normalizeSnapshotDimension(options.width, "width") ?? Math.max(1, Math.trunc(ctx.width))
    const height = normalizeSnapshotDimension(options.height, "height")
    const startOnNewLine = options.startOnNewLine ?? true
    const firstLineWidth =
      !startOnNewLine && ctx.tailColumn > 0 && ctx.tailColumn < ctx.width
        ? Math.min(width, ctx.width - ctx.tailColumn)
        : width
    const firstLineOffset = width - firstLineWidth
    const snapshotRenderer = createSnapshotRendererValue(
      ctx.renderContext,
      width,
      height ?? Math.max(1, ctx.renderContext.height),
      firstLineOffset,
    )
    const root = new BoxRenderable(snapshotRenderer.renderer, {
      id: `ember-scrollback-root-${emberScrollbackRootCounter++}`,
      position: "absolute",
      left: 0,
      top: 0,
      width,
      height: height ?? "auto",
      border: false,
      backgroundColor: "transparent",
      shouldFill: false,
      flexDirection: "column",
    })
    Object.defineProperty(snapshotRenderer.renderer, "root", { value: root, enumerable: true, configurable: true })

    const g = globalThis as Record<string | symbol, unknown>
    const shimMarker = Symbol.for("@opentui/ember/dom-document-shim")
    const hadPrevDocument = "document" in g
    const prevDocument = g.document
    const hadShimMarker = shimMarker in g
    const prevShimMarker = g[shimMarker]

    const doc = new OpenTUIDocument(snapshotRenderer.renderer)
    const restoreShims = installDOMShims(doc) as unknown
    const rootElement = new OpenTUIElement(doc, "box", root)
    const owner = Reflect.construct(OpenTUIOwner, [snapshotRenderer.renderer, ctx.renderContext, doc]) as OpenTUIOwner

    let renderResult: { destroy(): void } | undefined
    let disposed = false

    const teardown = () => {
      if (disposed) {
        return
      }
      disposed = true

      run(() => {
        renderResult?.destroy()
        destroy(owner)
      })
      doc.flushPendingDestroys()
      doc.markDisposed()

      if (typeof restoreShims === "function") {
        ;(restoreShims as () => void)()
      } else if (g.document === doc) {
        if (hadPrevDocument) {
          g.document = prevDocument
        } else {
          delete g.document
        }
        if (hadShimMarker) {
          g[shimMarker] = prevShimMarker
        } else {
          delete g[shimMarker]
        }
      }
    }

    try {
      const component =
        typeof target === "function" && !isEmberComponent(target)
          ? (target as (ctx: ScrollbackRenderContext) => EmberComponent)(ctx)
          : target
      const args = options.args ? { scrollback: ctx, ...options.args } : { scrollback: ctx }

      renderResult = renderIsolatedComponent(component, {
        into: rootElement as unknown as Element,
        owner,
        env: { document: doc },
        args,
      })

      return {
        root,
        width,
        height: height ?? resolveSnapshotHeight(ctx.renderContext, root, snapshotRenderer),
        rowColumns: options.rowColumns,
        startOnNewLine,
        trailingNewline: options.trailingNewline,
        teardown,
      }
    } catch (error) {
      teardown()
      root.destroyRecursively()
      throw error
    }
  }
}

export function writeEmberToScrollback(
  renderer: CliRenderer,
  target: EmberScrollbackTarget,
  options: EmberScrollbackWriterOptions = {},
): void {
  renderer.writeToScrollback(createScrollbackWriter(target, options))
}
