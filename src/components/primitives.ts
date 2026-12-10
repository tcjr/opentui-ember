import type { ComponentLike } from "@glint/template"
import type {
  AsciiFontSignature,
  BoldSignature,
  BoxSignature,
  BrSignature,
  CodeSignature,
  DiffSignature,
  ImageSignature,
  InputSignature,
  ItalicSignature,
  LineNumberSignature,
  LinkSignature,
  MarkdownSignature,
  ScrollBoxSignature,
  SelectSignature,
  SliderSignature,
  SpanSignature,
  TabSelectSignature,
  TextareaSignature,
  TextSignature,
  UnderlineSignature,
} from "../types/components.js"
import type { VideoSignature } from "../types/components.js"
import {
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
  SliderRenderable,
  TabSelectRenderable,
  TextareaRenderable,
  VideoRenderable,
} from "@opentui/core"
import {
  BoldSpanRenderable,
  EmberTextRenderable,
  ItalicSpanRenderable,
  LineBreakRenderable,
  LinkRenderable,
  SpanRenderable,
  UnderlineSpanRenderable,
} from "../renderables/text.js"
import { createRenderableComponent } from "./create-renderable-component.js"

// core layout & widget renderables
export const Box = createRenderableComponent(BoxRenderable) as unknown as ComponentLike<BoxSignature>
// Uses EmberTextRenderable instead of TextRenderable to apply HTML/CSS-style @whiteSpace collapsing on template text.
export const Text = createRenderableComponent(EmberTextRenderable) as unknown as ComponentLike<TextSignature>
export const Code = createRenderableComponent(CodeRenderable) as unknown as ComponentLike<CodeSignature>
export const Diff = createRenderableComponent(DiffRenderable) as unknown as ComponentLike<DiffSignature>
export const Markdown = createRenderableComponent(MarkdownRenderable) as unknown as ComponentLike<MarkdownSignature>
export const Input = createRenderableComponent(InputRenderable) as unknown as ComponentLike<InputSignature>
export const Select = createRenderableComponent(SelectRenderable) as unknown as ComponentLike<SelectSignature>
// SliderRenderable requires `orientation` at construction, before `@orientation` is applied.
// "horizontal" is only a placeholder: the `@orientation` arg, which the signature requires, replaces it.
export const Slider = createRenderableComponent(SliderRenderable, {
  constructorOptions: { orientation: "horizontal" },
}) as unknown as ComponentLike<SliderSignature>
export const Textarea = createRenderableComponent(TextareaRenderable) as unknown as ComponentLike<TextareaSignature>
export const ScrollBox = createRenderableComponent(ScrollBoxRenderable) as unknown as ComponentLike<ScrollBoxSignature>
export const AsciiFont = createRenderableComponent(ASCIIFontRenderable) as unknown as ComponentLike<AsciiFontSignature>
export const TabSelect = createRenderableComponent(TabSelectRenderable) as unknown as ComponentLike<TabSelectSignature>
export const LineNumber = createRenderableComponent(
  LineNumberRenderable,
) as unknown as ComponentLike<LineNumberSignature>
export const Image = createRenderableComponent(ImageRenderable) as unknown as ComponentLike<ImageSignature>
export const Video = createRenderableComponent(VideoRenderable) as unknown as ComponentLike<VideoSignature>

// text modifier components
export const Span = createRenderableComponent(SpanRenderable) as unknown as ComponentLike<SpanSignature>
export const Br = createRenderableComponent(LineBreakRenderable) as unknown as ComponentLike<BrSignature>
export const B = createRenderableComponent(BoldSpanRenderable) as unknown as ComponentLike<BoldSignature>
export const Strong = createRenderableComponent(BoldSpanRenderable) as unknown as ComponentLike<BoldSignature>
export const I = createRenderableComponent(ItalicSpanRenderable) as unknown as ComponentLike<ItalicSignature>
export const Em = createRenderableComponent(ItalicSpanRenderable) as unknown as ComponentLike<ItalicSignature>
export const U = createRenderableComponent(UnderlineSpanRenderable) as unknown as ComponentLike<UnderlineSignature>
export const A = createRenderableComponent(LinkRenderable) as unknown as ComponentLike<LinkSignature>
