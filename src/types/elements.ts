import type {
  ASCIIFontOptions,
  ASCIIFontRenderable,
  BaseRenderable,
  BoxOptions,
  BoxRenderable,
  CodeOptions,
  CodeRenderable,
  ContentChangeEvent,
  CursorChangeEvent,
  DiffRenderable,
  DiffRenderableOptions,
  ImageRenderable,
  ImageRenderableOptions,
  InputRenderable,
  InputRenderableOptions,
  KeyEvent,
  LineNumberOptions,
  LineNumberRenderable,
  MarkdownOptions,
  MarkdownRenderable,
  RenderContext,
  ScrollBoxOptions,
  ScrollBoxRenderable,
  SelectOption,
  SelectRenderable,
  SelectRenderableOptions,
  SubmitEvent,
  TabSelectOption,
  TabSelectRenderable,
  TabSelectRenderableOptions,
  TextareaOptions,
  TextareaRenderable,
  TextNodeOptions,
  TextNodeRenderable,
  TextOptions,
  TextRenderable,
  TimeToFirstDrawOptions,
  TimeToFirstDrawRenderable,
  VideoRenderable,
  VideoRenderableOptions,
} from "@opentui/core"
import type {
  BoldSpanRenderable,
  ItalicSpanRenderable,
  LineBreakRenderable,
  LinkOptions,
  LinkRenderable,
  SpanRenderable,
  UnderlineSpanRenderable,
} from "../catalogue/text.js"
import type { OpenTUIElement } from "../dom/element.js"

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
  [eventName: `on:${string}`]: ((...args: any[]) => void) | undefined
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

/** Component props that automatically compute excluded `style` properties. */
export type ComponentProps<TOptions, TRenderable extends BaseRenderable> = TOptions & {
  style?: Partial<Omit<TOptions, GetNonStyledProperties<RenderableConstructor<TRenderable>>>>
} & ElementProps<TRenderable>

export type TextProps = ComponentProps<TextOptions, TextRenderable>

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
  onInput?: (value: string) => void
  onChange?: (value: string) => void
  onSubmit?: (value: string) => void
}

export type TextareaProps = ComponentProps<TextareaOptions, TextareaRenderable> & {
  focused?: boolean
  onSubmit?: (event: SubmitEvent) => void
  onContentChange?: (event: ContentChangeEvent) => void
  onCursorChange?: (event: CursorChangeEvent) => void
  onKeyDown?: (event: KeyEvent) => void
  onKeyPress?: (event: KeyEvent) => void
}

export type CodeProps = ComponentProps<CodeOptions, CodeRenderable>

export type ImageProps = ComponentProps<ImageRenderableOptions, ImageRenderable>

export type VideoProps = ComponentProps<VideoRenderableOptions, VideoRenderable>

export type MarkdownProps = ComponentProps<MarkdownOptions, MarkdownRenderable>

export type DiffProps = ComponentProps<DiffRenderableOptions, DiffRenderable>

export type SelectProps = ComponentProps<SelectRenderableOptions, SelectRenderable> & {
  focused?: boolean
  onChange?: (index: number, option: SelectOption | null) => void
  onSelect?: (index: number, option: SelectOption | null) => void
}

export type ScrollBoxProps = ComponentProps<ScrollBoxOptions, ScrollBoxRenderable> & {
  focused?: boolean
  stickyScroll?: boolean
  stickyStart?: "bottom" | "top" | "left" | "right"
}

export type AsciiFontProps = ComponentProps<ASCIIFontOptions, ASCIIFontRenderable>

export type TabSelectProps = ComponentProps<TabSelectRenderableOptions, TabSelectRenderable> & {
  focused?: boolean
  onChange?: (index: number, option: TabSelectOption | null) => void
  onSelect?: (index: number, option: TabSelectOption | null) => void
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
> = TOptions & {
  style?: Partial<Omit<TOptions, GetNonStyledProperties<TConstructor>>>
} & ElementProps<ExtractRenderable<TConstructor>>

/** Helper type to map a component catalogue to typed component arg records. */
export type ExtendedIntrinsicElements<TComponentCatalogue extends Record<string, RenderableConstructor>> = {
  [TComponentName in keyof TComponentCatalogue]: ExtendedComponentProps<TComponentCatalogue[TComponentName]>
}

/**
 * Global augmentation interface for extended components.
 * Consumers can augment this interface via `declare module "@opentui/ember"`.
 */
export interface OpenTUIComponents {
  [componentName: string]: RenderableConstructor
}
