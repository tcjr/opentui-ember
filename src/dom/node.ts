import type { OpenTUIDocument } from "./document.js"

export const NODE_TYPE = {
  ELEMENT_NODE: 1,
  TEXT_NODE: 3,
  COMMENT_NODE: 8,
  DOCUMENT_NODE: 9,
  DOCUMENT_FRAGMENT_NODE: 11,
} as const

export abstract class OpenTUINode {
  public abstract readonly nodeType: number
  public abstract readonly nodeName: string

  public ownerDocument: OpenTUIDocument
  public parentNode: OpenTUINode | null = null
  protected readonly _childNodes: OpenTUINode[] = []
  public _previousSibling: OpenTUINode | null = null
  public _nextSibling: OpenTUINode | null = null

  constructor(ownerDocument: OpenTUIDocument) {
    this.ownerDocument = ownerDocument
  }

  public get childNodes(): OpenTUINode[] {
    return this._childNodes
  }

  public get firstChild(): OpenTUINode | null {
    return this._childNodes[0] ?? null
  }

  public get lastChild(): OpenTUINode | null {
    return this._childNodes[this._childNodes.length - 1] ?? null
  }

  public get nextSibling(): OpenTUINode | null {
    return this._nextSibling
  }

  public get previousSibling(): OpenTUINode | null {
    return this._previousSibling
  }

  public get parentElement(): OpenTUINode | null {
    return this.parentNode && this.parentNode.nodeType === NODE_TYPE.ELEMENT_NODE ? this.parentNode : null
  }

  public get isConnected(): boolean {
    let cursor: OpenTUINode | null = this
    while (cursor) {
      if (cursor.nodeType === NODE_TYPE.DOCUMENT_NODE) {
        return true
      }
      cursor = cursor.parentNode
    }
    return false
  }

  public abstract get textContent(): string
  public abstract set textContent(value: string)

  public _unlinkFromParent(): void {
    const parent = this.parentNode
    if (!parent) return

    const prev = this._previousSibling
    const next = this._nextSibling
    if (prev) prev._nextSibling = next
    if (next) next._previousSibling = prev

    const idx = parent._childNodes.indexOf(this)
    if (idx !== -1) {
      parent._childNodes.splice(idx, 1)
    }

    this.parentNode = null
    this._previousSibling = null
    this._nextSibling = null
  }

  protected _insertDomNode(newNode: OpenTUINode, refNode: OpenTUINode | null): void {
    if (refNode !== null && refNode.parentNode !== this) {
      throw new Error(
        "NotFoundError: The node before which the new node is to be inserted is not a child of this node.",
      )
    }
    if (newNode === refNode) {
      return
    }
    if (newNode.parentNode !== null) {
      newNode._unlinkFromParent()
    }

    newNode.parentNode = this

    if (refNode === null) {
      const prev = this._childNodes[this._childNodes.length - 1] ?? null
      newNode._previousSibling = prev
      newNode._nextSibling = null
      if (prev) prev._nextSibling = newNode
      this._childNodes.push(newNode)
      return
    }

    const refIndex = this._childNodes.indexOf(refNode)
    const prev = refNode._previousSibling
    newNode._previousSibling = prev
    newNode._nextSibling = refNode
    if (prev) prev._nextSibling = newNode
    refNode._previousSibling = newNode
    this._childNodes.splice(refIndex, 0, newNode)
  }

  protected _removeDomNode(child: OpenTUINode): void {
    if (child.parentNode !== this) {
      throw new Error("NotFoundError: The node to be removed is not a child of this node.")
    }
    child._unlinkFromParent()
  }
}
