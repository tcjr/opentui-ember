import { destroy } from "@ember/destroyable"
import { renderComponent, renderSettled } from "@ember/renderer"
import { run } from "@ember/runloop"
import {
  CliRenderer,
  CliRenderEvents,
  createCliRenderer,
  engine,
  type CliRendererConfig,
  type RootRenderable,
} from "@opentui/core"
import { OpenTUIDocument } from "../dom/document.js"
import type { OpenTUIElement } from "../dom/element.js"
import { installDOMShims } from "../dom/shims.js"
import { OpenTUIOwner } from "./owner.js"

export type EmberComponent = object

export interface EmberRoot {
  render: (component: EmberComponent, args?: Record<string, unknown>) => void
  unmount: () => void
}

export interface RenderOptions {
  args?: Record<string, unknown>
}

export function settled(): Promise<void> {
  return renderSettled()
}

export function createRoot(renderer: CliRenderer): EmberRoot {
  let doc: OpenTUIDocument | null = null
  let rootElement: OpenTUIElement<RootRenderable> | null = null
  let owner: OpenTUIOwner | null = null
  let currentResult: { destroy(): void } | null = null
  let restoreDocument: (() => void) | null = null
  let listeningDestroy = false

  const onRendererDestroy = () => {
    unmount()
  }

  const unmount = () => {
    if (listeningDestroy) {
      renderer.off(CliRenderEvents.DESTROY, onRendererDestroy)
      listeningDestroy = false
    }

    const resultToDestroy = currentResult
    const ownerToDestroy = owner
    const rootElementToClear = rootElement
    const docToFlush = doc
    const restoreToRun = restoreDocument

    currentResult = null
    owner = null
    rootElement = null
    doc = null
    restoreDocument = null

    if (resultToDestroy || ownerToDestroy) {
      run(() => {
        resultToDestroy?.destroy()
        if (ownerToDestroy) {
          destroy(ownerToDestroy)
        }
      })
    }

    if (rootElementToClear) {
      rootElementToClear.innerHTML = ""
    }

    if (docToFlush) {
      docToFlush.flushPendingDestroys()
      if (renderer.isDestroyed) {
        docToFlush.markDisposed()
      }
    }

    restoreToRun?.()
  }

  const renderIntoRoot = (component: EmberComponent, args?: Record<string, unknown>): void => {
    if (renderer.isDestroyed) {
      return
    }

    engine.attach(renderer)

    if (!listeningDestroy) {
      renderer.once(CliRenderEvents.DESTROY, onRendererDestroy)
      listeningDestroy = true
    }

    if (!doc || !rootElement || !owner) {
      doc = new OpenTUIDocument(renderer)
      restoreDocument = installDOMShims(doc)
      rootElement = doc.wrapRootRenderable(renderer.root)
      owner = new OpenTUIOwner(renderer, renderer, doc)
    } else if (currentResult) {
      const previous = currentResult
      currentResult = null
      run(() => {
        previous.destroy()
      })
      rootElement.innerHTML = ""
      doc.flushPendingDestroys()
      // Use a fresh root wrapper so ember-source's RENDER_CACHE does not retain a detached firstNode anchor.
      rootElement = doc.wrapRootRenderable(renderer.root)
    }

    let mounting = true
    let destroyRequested = false
    const originalDestroy = renderer.destroy.bind(renderer)

    renderer.destroy = () => {
      if (mounting) {
        destroyRequested = true
        return
      }
      originalDestroy()
    }

    try {
      currentResult = renderComponent(component, {
        into: rootElement as unknown as Element,
        owner,
        env: { document: doc },
        args,
      })
    } catch (error) {
      unmount()
      throw error
    } finally {
      mounting = false
      renderer.destroy = originalDestroy
    }

    if (destroyRequested) {
      originalDestroy()
    }
  }

  return {
    render: renderIntoRoot,
    unmount,
  }
}

export function mountEmberRoot(
  renderer: CliRenderer,
  component: EmberComponent,
  options: RenderOptions = {},
): EmberRoot {
  const root = createRoot(renderer)
  root.render(component, options.args)
  return root
}

export async function render(
  component: EmberComponent,
  rendererOrConfig: CliRenderer | CliRendererConfig = {},
  options: RenderOptions = {},
): Promise<EmberRoot> {
  const isExistingRenderer = rendererOrConfig instanceof CliRenderer
  const renderer = isExistingRenderer ? rendererOrConfig : await createCliRenderer(rendererOrConfig)

  const root = createRoot(renderer)
  if (renderer.isDestroyed) {
    return root
  }

  try {
    root.render(component, options.args)
    await settled()
    return root
  } catch (error) {
    root.unmount()
    if (!isExistingRenderer && !renderer.isDestroyed) {
      renderer.destroy()
    }
    throw error
  }
}
