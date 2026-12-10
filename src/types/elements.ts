import type {
  ASCIIFontOptions,
  ASCIIFontRenderable,
  BaseRenderable,
  BoxOptions,
  BoxRenderable,
  CodeOptions,
  CodeRenderable,
  DiffRenderable,
  DiffRenderableOptions,
  ImageRenderable,
  ImageRenderableOptions,
  InputRenderable,
  InputRenderableOptions,
  LineNumberOptions,
  LineNumberRenderable,
  MarkdownOptions,
  MarkdownRenderable,
  RenderContext,
  ScrollBoxOptions,
  ScrollBoxRenderable,
  SelectRenderable,
  SelectRenderableOptions,
  SliderOptions,
  SliderRenderable,
  TabSelectRenderable,
  TabSelectRenderableOptions,
  TextareaOptions,
  TextareaRenderable,
  TextNodeOptions,
  TextNodeRenderable,
  TextRenderable,
  TimeToFirstDrawOptions,
  TimeToFirstDrawRenderable,
  VideoRenderable,
  VideoRenderableOptions,
} from "@opentui/core"
import type {
  BoldSpanRenderable,
  EmberTextOptions,
  EmberTextRenderable,
  ItalicSpanRenderable,
  LineBreakRenderable,
  LinkOptions,
  LinkRenderable,
  SpanRenderable,
  UnderlineSpanRenderable,
} from "../renderables/text.js"
import type { OpenTUIElement } from "../dom/element.js"

type UppercaseLetter =
  | "A"
  | "B"
  | "C"
  | "D"
  | "E"
  | "F"
  | "G"
  | "H"
  | "I"
  | "J"
  | "K"
  | "L"
  | "M"
  | "N"
  | "O"
  | "P"
  | "Q"
  | "R"
  | "S"
  | "T"
  | "U"
  | "V"
  | "W"
  | "X"
  | "Y"
  | "Z"

/**
 * Strip void `onXxx` event callback props from renderable option types so event handling
 * goes uniformly through `{{on}}`. Value-returning transform callbacks (such as `CodeOptions.onHighlight`
 * and `CodeOptions.onChunks`) are preserved.
 */
export type OmitEventProps<TOptions> = {
  [K in keyof TOptions as K extends `on${UppercaseLetter}${string}`
    ? NonNullable<TOptions[K]> extends (this: any, ...args: any[]) => infer TReturn
      ? [TReturn] extends [void]
        ? never
        : K
      : never
    : K]: TOptions[K]
}

/** Properties that should not be included in the `style` prop. */
export type NonStyledProps =
  | "id"
  | "buffered"
  | "live"
  | "enableLayout"
  | "selectable"
  | "renderAfter"
  | "renderBefore"
  | `on${string}`

/** Ember-specific prop additions supported on every OpenTUI component. */
export type ElementProps<TRenderable = unknown> = {
  ref?: (el: TRenderable) => void
}

/** DOM facade element type exposed to Glint templates for `...attributes` and modifiers. */
export type OpenTUIComponentElement<TRenderable extends BaseRenderable | null = BaseRenderable | null> =
  OpenTUIElement<TRenderable> & Element

/** Base type for any OpenTUI renderable constructor. */
export type RenderableConstructor<TRenderable extends BaseRenderable = BaseRenderable> = new (
  ctx: RenderContext,
  options: any,
) => TRenderable

/** Extract the options type from a renderable constructor. */
export type ExtractRenderableOptions<TConstructor> = TConstructor extends new (
  ctx: RenderContext,
  options: infer TOptions,
) => any
  ? TOptions
  : never

/** Extract the renderable instance type from a constructor. */
export type ExtractRenderable<TConstructor> = TConstructor extends new (
  ctx: RenderContext,
  options: any,
) => infer TRenderable
  ? TRenderable
  : never

/** Determine which properties should be excluded from `style` for different renderable types. */
export type GetNonStyledProperties<TConstructor> =
  TConstructor extends RenderableConstructor<TextRenderable>
    ? NonStyledProps | "content"
    : TConstructor extends RenderableConstructor<BoxRenderable>
      ? NonStyledProps | "title" | "bottomTitle"
      : TConstructor extends RenderableConstructor<ASCIIFontRenderable>
        ? NonStyledProps | "text" | "selectable"
        : TConstructor extends RenderableConstructor<InputRenderable>
          ? NonStyledProps | "minLength" | "maxLength" | "placeholder" | "value"
          : TConstructor extends RenderableConstructor<TextareaRenderable>
            ? NonStyledProps | "placeholder" | "initialValue"
            : TConstructor extends RenderableConstructor<CodeRenderable>
              ?
                  | NonStyledProps
                  | "content"
                  | "filetype"
                  | "syntaxStyle"
                  | "treeSitterClient"
                  | "conceal"
                  | "drawUnstyledText"
              : TConstructor extends RenderableConstructor<MarkdownRenderable>
                ? NonStyledProps | "content" | "syntaxStyle" | "treeSitterClient" | "conceal" | "renderBlock"
                : TConstructor extends RenderableConstructor<ImageRenderable>
                  ? NonStyledProps | "source"
                  : TConstructor extends RenderableConstructor<VideoRenderable>
                    ?
                        | NonStyledProps
                        | "source"
                        | "autoplay"
                        | "loop"
                        | "audio"
                        | "muted"
                        | "volume"
                        | "avSyncOffsetMs"
                        | "maxFps"
                    : NonStyledProps

/** Component props that automatically compute excluded `style` properties and strip event callbacks. */
export type ComponentProps<TOptions, TRenderable extends BaseRenderable> = OmitEventProps<TOptions> & {
  style?: Partial<Omit<OmitEventProps<TOptions>, GetNonStyledProperties<RenderableConstructor<TRenderable>>>>
} & ElementProps<TRenderable>

// Uses EmberTextOptions/EmberTextRenderable instead of TextOptions/TextRenderable to expose the `@whiteSpace` prop
// that implements HTML/CSS-style template whitespace collapsing on `<Text>`.
export type TextProps = ComponentProps<EmberTextOptions, EmberTextRenderable>

export type SpanProps = ComponentProps<TextNodeOptions, TextNodeRenderable>

export type LinkProps = Omit<ComponentProps<LinkOptions, LinkRenderable>, "href"> & {
  href: string
}

export type LineBreakProps = Pick<ComponentProps<TextNodeOptions, LineBreakRenderable>, "id" | "ref">

export type BoxProps = ComponentProps<BoxOptions, BoxRenderable> & {
  focused?: boolean
}

export type InputProps = ComponentProps<InputRenderableOptions, InputRenderable> & {
  focused?: boolean
}

export type TextareaProps = ComponentProps<TextareaOptions, TextareaRenderable> & {
  focused?: boolean
}

export type CodeProps = ComponentProps<CodeOptions, CodeRenderable>

export type ImageProps = ComponentProps<ImageRenderableOptions, ImageRenderable>

export type VideoProps = ComponentProps<VideoRenderableOptions, VideoRenderable>

export type MarkdownProps = ComponentProps<MarkdownOptions, MarkdownRenderable>

export type DiffProps = ComponentProps<DiffRenderableOptions, DiffRenderable>

export type SelectProps = ComponentProps<SelectRenderableOptions, SelectRenderable> & {
  focused?: boolean
}

export type SliderProps = ComponentProps<SliderOptions, SliderRenderable>

export type ScrollBoxProps = ComponentProps<ScrollBoxOptions, ScrollBoxRenderable> & {
  focused?: boolean
  stickyScroll?: boolean
  stickyStart?: "bottom" | "top" | "left" | "right"
}

export type AsciiFontProps = ComponentProps<ASCIIFontOptions, ASCIIFontRenderable>

export type TabSelectProps = ComponentProps<TabSelectRenderableOptions, TabSelectRenderable> & {
  focused?: boolean
}

export type LineNumberProps = ComponentProps<LineNumberOptions, LineNumberRenderable> & {
  focused?: boolean
}

export type TimeToFirstDrawProps = ComponentProps<TimeToFirstDrawOptions, TimeToFirstDrawRenderable>

export type TextModifierProps = ComponentProps<TextNodeOptions, SpanRenderable>

export type BoldSpanProps = ComponentProps<TextNodeOptions, BoldSpanRenderable>

export type ItalicSpanProps = ComponentProps<TextNodeOptions, ItalicSpanRenderable>

export type UnderlineSpanProps = ComponentProps<TextNodeOptions, UnderlineSpanRenderable>

/** Convert a renderable constructor to Ember component props with proper style exclusions. */
export type ExtendedComponentProps<
  TConstructor extends RenderableConstructor,
  TOptions = ExtractRenderableOptions<TConstructor>,
> = OmitEventProps<TOptions> & {
  style?: Partial<Omit<OmitEventProps<TOptions>, GetNonStyledProperties<TConstructor>>>
} & ElementProps<ExtractRenderable<TConstructor>>
