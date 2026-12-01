import type { OpenTUIDocument } from "./document.js"
import { NODE_TYPE, OpenTUINode } from "./node.js"

export class OpenTUIComment extends OpenTUINode {
  public readonly nodeType = NODE_TYPE.COMMENT_NODE
  public readonly nodeName = "#comment"
  public data: string

  constructor(ownerDocument: OpenTUIDocument, data = "") {
    super(ownerDocument)
    this.data = String(data)
  }

  public get nodeValue(): string {
    return this.data
  }

  public set nodeValue(value: string | null) {
    this.data = value ?? ""
  }

  public get textContent(): string {
    return this.data
  }

  public set textContent(value: string) {
    this.data = value ?? ""
  }
}
