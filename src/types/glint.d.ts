import type { AttrValue } from "@glint/template"
import type {
  ASCIIFontRenderable,
  BoxRenderable,
  CodeRenderable,
  DiffRenderable,
  ImageRenderable,
  InputRenderable,
  LineNumberRenderable,
  MarkdownRenderable,
  ScrollBoxRenderable,
  SelectRenderable,
  TabSelectRenderable,
  TextareaRenderable,
  TextRenderable,
  TimeToFirstDrawRenderable,
  VideoRenderable,
} from "@opentui/core"
import type {
  BoldSpanRenderable,
  ItalicSpanRenderable,
  LineBreakRenderable,
  LinkRenderable,
  SpanRenderable,
  UnderlineSpanRenderable,
} from "../catalogue/text.js"
import type { OpenTUIComponentElement } from "./elements.js"

type OpenTUILowercaseAttributes<TProps> = {
  [K in keyof TProps]?: TProps[K] extends (...args: any[]) => any
    ? never
    : TProps[K] extends object | undefined
      ? AttrValue
      : TProps[K] | AttrValue
} & Record<string, AttrValue>

declare global {
  interface GlintCustomElementTagNameMap {
    box: OpenTUIComponentElement<BoxRenderable>
    text: OpenTUIComponentElement<TextRenderable>
    code: OpenTUIComponentElement<CodeRenderable>
    diff: OpenTUIComponentElement<DiffRenderable>
    markdown: OpenTUIComponentElement<MarkdownRenderable>
    input: OpenTUIComponentElement<InputRenderable>
    select: OpenTUIComponentElement<SelectRenderable>
    textarea: OpenTUIComponentElement<TextareaRenderable>
    scrollbox: OpenTUIComponentElement<ScrollBoxRenderable>
    "ascii-font": OpenTUIComponentElement<ASCIIFontRenderable>
    ascii_font: OpenTUIComponentElement<ASCIIFontRenderable>
    "tab-select": OpenTUIComponentElement<TabSelectRenderable>
    tab_select: OpenTUIComponentElement<TabSelectRenderable>
    "line-number": OpenTUIComponentElement<LineNumberRenderable>
    line_number: OpenTUIComponentElement<LineNumberRenderable>
    image: OpenTUIComponentElement<ImageRenderable>
    video: OpenTUIComponentElement<VideoRenderable>
    span: OpenTUIComponentElement<SpanRenderable>
    br: OpenTUIComponentElement<LineBreakRenderable>
    b: OpenTUIComponentElement<BoldSpanRenderable>
    strong: OpenTUIComponentElement<BoldSpanRenderable>
    i: OpenTUIComponentElement<ItalicSpanRenderable>
    em: OpenTUIComponentElement<ItalicSpanRenderable>
    u: OpenTUIComponentElement<UnderlineSpanRenderable>
    a: OpenTUIComponentElement<LinkRenderable>
    "time-to-first-draw": OpenTUIComponentElement<TimeToFirstDrawRenderable>
    time_to_first_draw: OpenTUIComponentElement<TimeToFirstDrawRenderable>

    "opentui-box": OpenTUIComponentElement<BoxRenderable>
    "opentui-text": OpenTUIComponentElement<TextRenderable>
    "opentui-code": OpenTUIComponentElement<CodeRenderable>
    "opentui-diff": OpenTUIComponentElement<DiffRenderable>
    "opentui-markdown": OpenTUIComponentElement<MarkdownRenderable>
    "opentui-input": OpenTUIComponentElement<InputRenderable>
    "opentui-select": OpenTUIComponentElement<SelectRenderable>
    "opentui-textarea": OpenTUIComponentElement<TextareaRenderable>
    "opentui-scrollbox": OpenTUIComponentElement<ScrollBoxRenderable>
    "opentui-ascii-font": OpenTUIComponentElement<ASCIIFontRenderable>
    "opentui-tab-select": OpenTUIComponentElement<TabSelectRenderable>
    "opentui-line-number": OpenTUIComponentElement<LineNumberRenderable>
    "opentui-image": OpenTUIComponentElement<ImageRenderable>
    "opentui-video": OpenTUIComponentElement<VideoRenderable>
    "opentui-span": OpenTUIComponentElement<SpanRenderable>
    "opentui-br": OpenTUIComponentElement<LineBreakRenderable>
    "opentui-b": OpenTUIComponentElement<BoldSpanRenderable>
    "opentui-strong": OpenTUIComponentElement<BoldSpanRenderable>
    "opentui-i": OpenTUIComponentElement<ItalicSpanRenderable>
    "opentui-em": OpenTUIComponentElement<ItalicSpanRenderable>
    "opentui-u": OpenTUIComponentElement<UnderlineSpanRenderable>
    "opentui-a": OpenTUIComponentElement<LinkRenderable>
    "opentui-time-to-first-draw": OpenTUIComponentElement<TimeToFirstDrawRenderable>
  }

  interface GlintCustomElementAttributesMap {
    box: OpenTUILowercaseAttributes<{
      id?: string
      title?: string
      bottomTitle?: string
      border?: boolean
      borderStyle?: string
      width?: number | string
      height?: number | string
      flexDirection?: string
      padding?: number
    }>
    text: OpenTUILowercaseAttributes<{ id?: string; content?: string; fg?: string; bg?: string }>
    span: OpenTUILowercaseAttributes<{ id?: string; fg?: string; bg?: string }>
    b: OpenTUILowercaseAttributes<{ id?: string; fg?: string; bg?: string }>
    strong: OpenTUILowercaseAttributes<{ id?: string; fg?: string; bg?: string }>
    i: OpenTUILowercaseAttributes<{ id?: string; fg?: string; bg?: string }>
    em: OpenTUILowercaseAttributes<{ id?: string; fg?: string; bg?: string }>
    u: OpenTUILowercaseAttributes<{ id?: string; fg?: string; bg?: string }>
    br: OpenTUILowercaseAttributes<{ id?: string }>
    a: OpenTUILowercaseAttributes<{ id?: string; href?: string; fg?: string; bg?: string }>
    input: OpenTUILowercaseAttributes<{ id?: string; value?: string; placeholder?: string; focused?: boolean }>
    select: OpenTUILowercaseAttributes<{ id?: string; focused?: boolean }>
    textarea: OpenTUILowercaseAttributes<{
      id?: string
      initialValue?: string
      placeholder?: string
      focused?: boolean
    }>
    scrollbox: OpenTUILowercaseAttributes<{ id?: string; focused?: boolean }>
    "ascii-font": OpenTUILowercaseAttributes<{ id?: string; text?: string; font?: string }>
    ascii_font: OpenTUILowercaseAttributes<{ id?: string; text?: string; font?: string }>
    "tab-select": OpenTUILowercaseAttributes<{ id?: string; focused?: boolean }>
    tab_select: OpenTUILowercaseAttributes<{ id?: string; focused?: boolean }>
    "line-number": OpenTUILowercaseAttributes<{ id?: string; focused?: boolean }>
    line_number: OpenTUILowercaseAttributes<{ id?: string; focused?: boolean }>
    code: OpenTUILowercaseAttributes<{ id?: string; content?: string; filetype?: string }>
    diff: OpenTUILowercaseAttributes<{ id?: string; diff?: string }>
    markdown: OpenTUILowercaseAttributes<{ id?: string; content?: string }>
    image: OpenTUILowercaseAttributes<{ id?: string }>
    video: OpenTUILowercaseAttributes<{ id?: string }>
    "time-to-first-draw": OpenTUILowercaseAttributes<{ id?: string; label?: string; precision?: number; fg?: string }>
    time_to_first_draw: OpenTUILowercaseAttributes<{ id?: string; label?: string; precision?: number; fg?: string }>
  }
}

export {}
