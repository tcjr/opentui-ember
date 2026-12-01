import { OpenTUIComment } from "./comment.js"
import type { OpenTUIDocument } from "./document.js"
import { OpenTUIElement } from "./element.js"
import { OpenTUIDocumentFragment } from "./fragment.js"
import { OpenTUINode } from "./node.js"
import { OpenTUITextNode } from "./text-node.js"

const DOCUMENT_SHIM_MARKER = Symbol.for("@opentui/ember/dom-document-shim")

export interface GlobalDocumentSnapshot {
  hadDocument: boolean
  previousDocument: unknown
  previousMarker: unknown
}

export function pushGlobalDocument(activeDocument: OpenTUIDocument): () => void {
  const g = globalThis as Record<string | symbol, unknown>
  const snapshot: GlobalDocumentSnapshot = {
    hadDocument: "document" in g,
    previousDocument: g.document,
    previousMarker: g[DOCUMENT_SHIM_MARKER],
  }

  if (typeof g.document === "undefined" || g[DOCUMENT_SHIM_MARKER] === true) {
    g.document = activeDocument
    g[DOCUMENT_SHIM_MARKER] = true
  }

  return () => restoreGlobalDocument(snapshot, activeDocument)
}

export function restoreGlobalDocument(snapshot: GlobalDocumentSnapshot, expectedDocument?: OpenTUIDocument): void {
  const g = globalThis as Record<string | symbol, unknown>
  if (expectedDocument !== undefined && g.document !== expectedDocument) {
    return
  }

  if (snapshot.previousMarker === undefined) {
    delete g[DOCUMENT_SHIM_MARKER]
  } else {
    g[DOCUMENT_SHIM_MARKER] = snapshot.previousMarker
  }

  if (!snapshot.hadDocument || snapshot.previousDocument === undefined) {
    delete g.document
  } else {
    g.document = snapshot.previousDocument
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
