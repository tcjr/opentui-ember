import {
  RootTextNodeRenderable,
  TextAttributes,
  TextNodeRenderable,
  TextRenderable,
  type RenderContext,
  type TextChunk,
  type TextNodeOptions,
  type TextOptions,
} from "@opentui/core"

export type WhiteSpaceMode = "normal" | "pre" | "pre-wrap" | "pre-line"

export interface EmberTextOptions extends TextOptions {
  whiteSpace?: WhiteSpaceMode
}

type InheritedTextStyle = Parameters<TextNodeRenderable["mergeStyles"]>[0]

function collectForcedBreakFlags(node: TextNodeRenderable, out: boolean[] = []): boolean[] {
  const isForcedBreak = node instanceof LineBreakRenderable
  for (const child of node.children) {
    if (typeof child === "string") {
      out.push(isForcedBreak)
    } else {
      collectForcedBreakFlags(child, out)
    }
  }
  return out
}

export function normalizeTextChunks(chunks: TextChunk[], root: TextNodeRenderable, mode: WhiteSpaceMode): TextChunk[] {
  if (mode === "pre" || mode === "pre-wrap" || chunks.length === 0) {
    return chunks
  }

  const forcedBreakFlags = collectForcedBreakFlags(root)
  const result: TextChunk[] = []
  let atLineStart = true
  let pendingSpace: TextChunk | null = null

  const pushForcedBreak = (chunk: TextChunk): void => {
    pendingSpace = null
    result.push({ ...chunk, text: "\n" })
    atLineStart = true
  }

  const pushCollapsedSegment = (chunk: TextChunk, raw: string, collapsePattern: RegExp): void => {
    let text = raw.replace(collapsePattern, " ")
    if (text === "") {
      return
    }
    if (text === " ") {
      if (!atLineStart && pendingSpace === null) {
        pendingSpace = { ...chunk, text: " " }
      }
      return
    }

    const hasLeadingSpace = text.startsWith(" ")
    const hasTrailingSpace = text.endsWith(" ")
    if (hasLeadingSpace) {
      text = text.slice(1)
    }
    if (hasTrailingSpace) {
      text = text.slice(0, -1)
    }

    if (!atLineStart) {
      if (pendingSpace !== null) {
        result.push(pendingSpace)
        pendingSpace = null
      } else if (hasLeadingSpace) {
        text = ` ${text}`
      }
    }

    result.push({ ...chunk, text })
    atLineStart = false
    if (hasTrailingSpace) {
      pendingSpace = { ...chunk, text: " " }
    }
  }

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!
    if (forcedBreakFlags[i]) {
      pushForcedBreak(chunk)
      continue
    }

    if (mode === "normal") {
      pushCollapsedSegment(chunk, chunk.text, /[ \t\r\n\f]+/g)
    } else {
      // mode === "pre-line": preserve explicit line breaks, collapse horizontal spaces around them.
      const lines = chunk.text.replace(/\r\n?/g, "\n").split("\n")
      for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        if (lineIdx > 0) {
          pushForcedBreak(chunk)
        }
        pushCollapsedSegment(chunk, lines[lineIdx]!, /[ \t\f]+/g)
      }
    }
  }

  return result
}

class EmberRootTextNodeRenderable extends RootTextNodeRenderable {
  private readonly emberTextParent: EmberTextRenderable

  constructor(ctx: RenderContext, options: TextNodeOptions, textParent: EmberTextRenderable) {
    super(ctx, options, textParent)
    this.emberTextParent = textParent
  }

  public override gatherWithInheritedStyle(parentStyle?: InheritedTextStyle): TextChunk[] {
    const chunks = super.gatherWithInheritedStyle(parentStyle)
    return normalizeTextChunks(chunks, this, this.emberTextParent.whiteSpace)
  }

  public override prepareWithInheritedStyle(parentStyle: InheritedTextStyle): {
    chunks: TextChunk[]
    acknowledge: () => void
  } {
    const prepared = super.prepareWithInheritedStyle(parentStyle)
    const mode = this.emberTextParent.whiteSpace
    if (mode === "pre" || mode === "pre-wrap") {
      return prepared
    }
    return {
      chunks: normalizeTextChunks(prepared.chunks, this, mode),
      acknowledge: prepared.acknowledge,
    }
  }
}

/**
 * `TextRenderable` subclass that applies HTML/CSS-style `whiteSpace` collapsing when composing
 * child text nodes (default `"normal"`), since `@opentui/core`'s `TextRenderable` renders raw
 * template newlines and indentation verbatim.
 */
export class EmberTextRenderable extends TextRenderable {
  private _whiteSpace: WhiteSpaceMode = "normal"

  constructor(ctx: RenderContext, options: EmberTextOptions) {
    super(ctx, options)
    this._whiteSpace = options.whiteSpace ?? "normal"
  }

  public get whiteSpace(): WhiteSpaceMode {
    return this._whiteSpace
  }

  public set whiteSpace(value: WhiteSpaceMode | undefined) {
    const next = value ?? "normal"
    if (next === this._whiteSpace) {
      return
    }
    this._whiteSpace = next
    this.rootTextNode?.requestRender()
  }

  public override get textNode(): RootTextNodeRenderable {
    if (!this.rootTextNode) {
      this.rootTextNode = new EmberRootTextNodeRenderable(
        this._ctx,
        {
          id: `${this.id}-root`,
          fg: this._defaultFg,
          bg: this._defaultBg,
          attributes: this._defaultAttributes,
        },
        this,
      )
    }
    return this.rootTextNode
  }
}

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
