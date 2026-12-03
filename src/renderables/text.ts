import { TextAttributes, TextNodeRenderable, type RenderContext, type TextNodeOptions } from "@opentui/core"

export class SpanRenderable extends TextNodeRenderable {
  protected readonly _ctx: RenderContext | null

  constructor(ctx: RenderContext | null, options: TextNodeOptions) {
    super(options)
    this._ctx = ctx
  }
}

class TextModifierRenderable extends SpanRenderable {
  constructor(options: TextNodeOptions, attribute: number) {
    super(null, options)
    this.attributes = (this.attributes || 0) | attribute
  }
}

export class BoldSpanRenderable extends TextModifierRenderable {
  constructor(_ctx: RenderContext | null, options: TextNodeOptions) {
    super(options, TextAttributes.BOLD)
  }
}

export class ItalicSpanRenderable extends TextModifierRenderable {
  constructor(_ctx: RenderContext | null, options: TextNodeOptions) {
    super(options, TextAttributes.ITALIC)
  }
}

export class UnderlineSpanRenderable extends TextModifierRenderable {
  constructor(_ctx: RenderContext | null, options: TextNodeOptions) {
    super(options, TextAttributes.UNDERLINE)
  }
}

export class LineBreakRenderable extends SpanRenderable {
  constructor(_ctx: RenderContext | null, options: TextNodeOptions) {
    super(null, options)
    this.add()
  }

  public override add(): number {
    return super.add("\n")
  }
}

export interface LinkOptions extends TextNodeOptions {
  href?: string
}

export class LinkRenderable extends SpanRenderable {
  constructor(_ctx: RenderContext | null, options: LinkOptions) {
    const linkOptions: TextNodeOptions = options.href
      ? {
          ...options,
          link: { url: options.href },
        }
      : options
    super(null, linkOptions)
  }
}
