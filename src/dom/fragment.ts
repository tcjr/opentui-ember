import type { OpenTUIDocument } from "./document.js"
import { NODE_TYPE, OpenTUINode } from "./node.js"

export class OpenTUIDocumentFragment extends OpenTUINode {
  public readonly nodeType = NODE_TYPE.DOCUMENT_FRAGMENT_NODE
  public readonly nodeName = "#document-fragment"

  constructor(ownerDocument: OpenTUIDocument) {
    super(ownerDocument)
  }

  public insertBefore<T extends OpenTUINode>(newNode: T, refNode: OpenTUINode | null = null): T {
    if (newNode.nodeType === NODE_TYPE.DOCUMENT_FRAGMENT_NODE) {
      const children = [...newNode.childNodes]
      for (const child of children) {
        this.insertBefore(child, refNode)
      }
      return newNode
    }
    this._insertDomNode(newNode, refNode)
    return newNode
  }

  public appendChild<T extends OpenTUINode>(newNode: T): T {
    return this.insertBefore(newNode, null)
  }

  public removeChild<T extends OpenTUINode>(oldNode: T): T {
    this._removeDomNode(oldNode)
    return oldNode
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
    if (value) {
      this.appendChild(this.ownerDocument.createTextNode(value))
    }
  }
}
