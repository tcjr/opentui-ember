import type { ComponentLike } from "@glint/template"
import type {
  ASCIIFontRenderable,
  BaseRenderable,
  BoxRenderable,
  CodeRenderable,
  DiffRenderable,
  ImageRenderable,
  InputRenderable,
  LineNumberRenderable,
  MarkdownRenderable,
  ScrollBoxRenderable,
  SelectRenderable,
  SliderRenderable,
  TabSelectRenderable,
  TextareaRenderable,
  TimeToFirstDrawRenderable,
  VideoRenderable,
} from "@opentui/core"
import type {
  BoldSpanRenderable,
  EmberTextRenderable,
  ItalicSpanRenderable,
  LineBreakRenderable,
  LinkRenderable,
  SpanRenderable,
  UnderlineSpanRenderable,
} from "../renderables/text.js"
import type { OpenTUIElement } from "../dom/element.js"
import type {
  AsciiFontProps,
  BoldSpanProps,
  BoxProps,
  CodeProps,
  DiffProps,
  ExtendedComponentProps,
  ImageProps,
  InputProps,
  ItalicSpanProps,
  LineBreakProps,
  LineNumberProps,
  LinkProps,
  MarkdownProps,
  OpenTUIComponentElement,
  RenderableConstructor,
  ScrollBoxProps,
  SelectProps,
  SliderProps,
  SpanProps,
  TabSelectProps,
  TextareaProps,
  TextProps,
  TimeToFirstDrawProps,
  UnderlineSpanProps,
  VideoProps,
} from "./elements.js"

export interface RenderableComponentSignature<
  TArgs extends Record<string, any>,
  TRenderable extends BaseRenderable | null = BaseRenderable,
  TBlocks extends Record<string, unknown[]> = { default: [] },
> {
  Element: OpenTUIComponentElement<TRenderable>
  Args: TArgs
  Blocks: TBlocks
}

export type OpenTUIEmberComponent<
  TArgs extends Record<string, any>,
  TRenderable extends BaseRenderable | null = BaseRenderable,
  TBlocks extends Record<string, unknown[]> = { default: [] },
> = ComponentLike<RenderableComponentSignature<TArgs, TRenderable, TBlocks>>

export type BoxSignature = RenderableComponentSignature<BoxProps, BoxRenderable, { default: [] }>
// Uses EmberTextRenderable instead of TextRenderable because `<Text>` handles HTML/CSS-style `@whiteSpace` collapsing.
export type TextSignature = RenderableComponentSignature<TextProps, EmberTextRenderable, { default: [] }>
export type CodeSignature = RenderableComponentSignature<CodeProps, CodeRenderable, {}>
export type DiffSignature = RenderableComponentSignature<DiffProps, DiffRenderable, {}>
export type MarkdownSignature = RenderableComponentSignature<MarkdownProps, MarkdownRenderable, {}>
export type InputSignature = RenderableComponentSignature<InputProps, InputRenderable, {}>
export type SelectSignature = RenderableComponentSignature<SelectProps, SelectRenderable, {}>
export type SliderSignature = RenderableComponentSignature<SliderProps, SliderRenderable, {}>
export type TextareaSignature = RenderableComponentSignature<TextareaProps, TextareaRenderable, {}>
export type ScrollBoxSignature = RenderableComponentSignature<ScrollBoxProps, ScrollBoxRenderable, { default: [] }>
export type AsciiFontSignature = RenderableComponentSignature<AsciiFontProps, ASCIIFontRenderable, {}>
export type TabSelectSignature = RenderableComponentSignature<TabSelectProps, TabSelectRenderable, {}>
export type LineNumberSignature = RenderableComponentSignature<LineNumberProps, LineNumberRenderable, { default: [] }>
export type ImageSignature = RenderableComponentSignature<ImageProps, ImageRenderable, {}>
export type VideoSignature = RenderableComponentSignature<VideoProps, VideoRenderable, {}>

export type SpanSignature = RenderableComponentSignature<SpanProps, SpanRenderable, { default: [] }>
export type BrSignature = RenderableComponentSignature<LineBreakProps, LineBreakRenderable, {}>
export type BoldSignature = RenderableComponentSignature<BoldSpanProps, BoldSpanRenderable, { default: [] }>
export type ItalicSignature = RenderableComponentSignature<ItalicSpanProps, ItalicSpanRenderable, { default: [] }>
export type UnderlineSignature = RenderableComponentSignature<
  UnderlineSpanProps,
  UnderlineSpanRenderable,
  { default: [] }
>
export type LinkSignature = RenderableComponentSignature<LinkProps, LinkRenderable, { default: [] }>
export type TimeToFirstDrawSignature = RenderableComponentSignature<TimeToFirstDrawProps, TimeToFirstDrawRenderable, {}>

export type ExtendedRenderableComponent<TConstructor extends RenderableConstructor> = OpenTUIEmberComponent<
  ExtendedComponentProps<TConstructor>,
  InstanceType<TConstructor>,
  { default: [] }
>

export interface PortalProps {
  mount?: BaseRenderable | OpenTUIElement | null | undefined
  ref?: (container: BoxRenderable) => void
}

export interface PortalSignature {
  Element: null
  Args: PortalProps
  Blocks: {
    default: []
  }
}
