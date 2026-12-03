import { OpenTUIComment } from "./comment.js"
import type { OpenTUIDocument } from "./document.js"
import { OpenTUIElement } from "./element.js"
import { OpenTUIDocumentFragment } from "./fragment.js"
import { OpenTUINode } from "./node.js"
import { OpenTUITextNode } from "./text-node.js"

const DOCUMENT_SHIM_MARKER = Symbol.for("@opentui/ember/dom-document-shim")
const DOCUMENT_SHIM_STACK = Symbol.for("@opentui/ember/dom-document-stack")

interface DocumentStackEntry {
  doc: OpenTUIDocument
}

interface DocumentShimState {
  stack: DocumentStackEntry[]
  hasOriginalDescriptor: boolean
  originalDescriptor: PropertyDescriptor | undefined
}

function setGlobalDocument(
  g: Record<string | symbol, unknown>,
  doc: OpenTUIDocument,
  descriptor: PropertyDescriptor | undefined,
): void {
  if (!descriptor || descriptor.configurable) {
    Object.defineProperty(g, "document", {
      value: doc,
      writable: true,
      enumerable: true,
      configurable: true,
    })
    return
  }

  if (descriptor.writable) {
    g.document = doc
    return
  }

  throw new TypeError("Cannot override non-configurable, non-writable globalThis.document")
}

export function pushGlobalDocument(activeDocument: OpenTUIDocument): () => void {
  const g = globalThis as Record<string | symbol, unknown>
  const existingState = g[DOCUMENT_SHIM_STACK] as DocumentShimState | undefined
  const currentDescriptor = Object.getOwnPropertyDescriptor(g, "document")

  let state = existingState
  if (!state) {
    if (currentDescriptor && !currentDescriptor.configurable && !currentDescriptor.writable) {
      return () => {}
    }

    state = {
      stack: [],
      hasOriginalDescriptor: currentDescriptor !== undefined,
      originalDescriptor: currentDescriptor,
    }
  }

  setGlobalDocument(g, activeDocument, currentDescriptor)

  const entry: DocumentStackEntry = { doc: activeDocument }
  if (!existingState) {
    g[DOCUMENT_SHIM_STACK] = state
  }
  state.stack.push(entry)
  g[DOCUMENT_SHIM_MARKER] = true

  let popped = false
  return () => {
    if (popped) {
      return
    }
    popped = true

    const currentState = g[DOCUMENT_SHIM_STACK] as DocumentShimState | undefined
    if (!currentState) {
      return
    }

    const index = currentState.stack.indexOf(entry)
    if (index !== -1) {
      currentState.stack.splice(index, 1)
    }

    if (currentState.stack.length > 0) {
      const nextDocument = currentState.stack[currentState.stack.length - 1]!.doc
      setGlobalDocument(g, nextDocument, Object.getOwnPropertyDescriptor(g, "document"))
      g[DOCUMENT_SHIM_MARKER] = true
      return
    }

    delete g[DOCUMENT_SHIM_STACK]
    delete g[DOCUMENT_SHIM_MARKER]
    if (currentState.hasOriginalDescriptor && currentState.originalDescriptor) {
      Object.defineProperty(g, "document", currentState.originalDescriptor)
    } else {
      delete g.document
    }
  }
}

export function installDOMShims(activeDocument?: OpenTUIDocument): () => void {
  const g = globalThis as Record<string | symbol, unknown>

  if (typeof g.Node === "undefined") {
    g.Node = OpenTUINode
  }
  if (typeof g.Element === "undefined") {
    g.Element = OpenTUIElement
  }
  if (typeof g.HTMLElement === "undefined") {
    g.HTMLElement = OpenTUIElement
  }
  if (typeof g.Text === "undefined") {
    g.Text = OpenTUITextNode
  }
  if (typeof g.Comment === "undefined") {
    g.Comment = OpenTUIComment
  }
  if (typeof g.DocumentFragment === "undefined") {
    g.DocumentFragment = OpenTUIDocumentFragment
  }

  if (typeof g.requestAnimationFrame === "undefined") {
    g.requestAnimationFrame = (callback: (timestamp: number) => void): ReturnType<typeof setTimeout> => {
      return setTimeout(() => callback(performance.now()), 16)
    }
  }
  if (typeof g.cancelAnimationFrame === "undefined") {
    g.cancelAnimationFrame = (handle: ReturnType<typeof setTimeout>): void => {
      clearTimeout(handle)
    }
  }

  if (activeDocument) {
    return pushGlobalDocument(activeDocument)
  }

  return () => {}
}
