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
  SpanSignature,
  TabSelectSignature,
  TextareaSignature,
  TextSignature,
  UnderlineSignature,
} from "../types/components.js"
import type { VideoSignature } from "../types/components.js"
import { createRenderableComponent } from "./create-renderable-component.js"

// 14 core layout & widget renderables
export const Box = createRenderableComponent("box") as unknown as ComponentLike<BoxSignature>
export const Text = createRenderableComponent("text") as unknown as ComponentLike<TextSignature>
export const Code = createRenderableComponent("code") as unknown as ComponentLike<CodeSignature>
export const Diff = createRenderableComponent("diff") as unknown as ComponentLike<DiffSignature>
export const Markdown = createRenderableComponent("markdown") as unknown as ComponentLike<MarkdownSignature>
export const Input = createRenderableComponent("input") as unknown as ComponentLike<InputSignature>
export const Select = createRenderableComponent("select") as unknown as ComponentLike<SelectSignature>
export const Textarea = createRenderableComponent("textarea") as unknown as ComponentLike<TextareaSignature>
export const ScrollBox = createRenderableComponent("scrollbox") as unknown as ComponentLike<ScrollBoxSignature>
export const AsciiFont = createRenderableComponent("ascii-font") as unknown as ComponentLike<AsciiFontSignature>
export const TabSelect = createRenderableComponent("tab-select") as unknown as ComponentLike<TabSelectSignature>
export const LineNumber = createRenderableComponent("line-number") as unknown as ComponentLike<LineNumberSignature>
export const Image = createRenderableComponent("image") as unknown as ComponentLike<ImageSignature>
export const Video = createRenderableComponent("video") as unknown as ComponentLike<VideoSignature>

// 8 text modifier components
export const Span = createRenderableComponent("span") as unknown as ComponentLike<SpanSignature>
export const Br = createRenderableComponent("br") as unknown as ComponentLike<BrSignature>
export const B = createRenderableComponent("b") as unknown as ComponentLike<BoldSignature>
export const Strong = createRenderableComponent("strong") as unknown as ComponentLike<BoldSignature>
export const I = createRenderableComponent("i") as unknown as ComponentLike<ItalicSignature>
export const Em = createRenderableComponent("em") as unknown as ComponentLike<ItalicSignature>
export const U = createRenderableComponent("u") as unknown as ComponentLike<UnderlineSignature>
export const A = createRenderableComponent("a") as unknown as ComponentLike<LinkSignature>
