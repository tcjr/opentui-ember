import {
  type BaseRenderable,
  createTextAttributes,
  ImageRenderable,
  isStyledText,
  isTextNodeRenderable,
  type RGBA,
  setRenderableProp,
  TextTableRenderable,
} from "@opentui/core"
import { log } from "./log.js"

export interface TextNodeStyleProps {
  fg?: string | RGBA
  bg?: string | RGBA
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strikethrough?: boolean
  dim?: boolean
  reverse?: boolean
  blink?: boolean
  attributes?: number
}

const STRING_ATTRS = new Set([
  "id",
  "text",
  "content",
  "title",
  "value",
  "placeholder",
  "href",
  "filetype",
  "diff",
  "src",
  "source",
  "name",
  "label",
  "borderStyle",
  "flexDirection",
  "justifyContent",
  "alignItems",
  "alignSelf",
  "alignContent",
  "flexWrap",
  "position",
  "overflow",
  "fg",
  "bg",
  "color",
  "backgroundColor",
  "borderColor",
  "focusedBorderColor",
  "selectionBg",
  "selectionFg",
  "font",
  "wrapMode",
  "whiteSpace",
  "titleAlignment",
])

export function coerceHtmlAttributeValue(name: string, value: unknown): unknown {
  if (typeof value !== "string") {
    return value
  }
  if (value === "") {
    return STRING_ATTRS.has(name) ? "" : true
  }
  if (STRING_ATTRS.has(name)) {
    return value
  }
  if (value === "true") {
    return true
  }
  if (value === "false") {
    return false
  }
  if (/^-?\d+(?:\.\d+)?$/.test(value)) {
    const num = Number(value)
    if (Number.isFinite(num)) {
      return num
    }
  }
  return value
}

/**
 * Non-event transform callbacks on `@opentui/core` renderables whose return values are consumed by the renderable
 * (not void pub-sub event listeners representable via `{{on}}`).
 */
const ALLOWED_TRANSFORM_CALLBACK_PROPS = new Set(["onHighlight", "onChunks"])

function isBlockedEventProp(name: string): boolean {
  if (name.startsWith("on:")) {
    return true
  }
  if (/^on[A-Z]/.test(name) && !ALLOWED_TRANSFORM_CALLBACK_PROPS.has(name)) {
    return true
  }
  return false
}

export function applyRenderableProp(node: BaseRenderable, name: string, value: unknown, prev: unknown): void {
  if (name === "ref" || name === "children" || isBlockedEventProp(name)) {
    return
  }

  if (isTextNodeRenderable(node)) {
    if (name === "href") {
      node.link = value ? { url: String(value) } : undefined
      return
    }

    if (name === "style") {
      const prevStyle = (prev as TextNodeStyleProps | undefined) ?? undefined
      const nextStyle = (value as TextNodeStyleProps | undefined) ?? undefined
      node.attributes = (node.attributes & ~createTextAttributes(prevStyle)) | createTextAttributes(nextStyle)
      node.fg = nextStyle?.fg
      node.bg = nextStyle?.bg
      return
    }

    if (name === "fg" || name === "bg" || name === "attributes" || name === "link" || name === "id") {
      ;(node as unknown as Record<string, unknown>)[name] =
        name === "attributes" ? ((value as number | undefined) ?? 0) : value
    }
    return
  }

  switch (name) {
    case "id":
      log("Id mapped", node.id, "=", value)
      ;(node as unknown as Record<string, unknown>).id = value
      break
    case "text":
    case "content": {
      if (name === "content" && (node instanceof TextTableRenderable || isStyledText(value))) {
        ;(node as unknown as Record<string, unknown>).content = value
        break
      }
      const textValue = typeof value === "string" ? value : Array.isArray(value) ? value.join("") : `${value ?? ""}`
      ;(node as unknown as Record<string, unknown>)[name] = textValue
      break
    }
    default:
      setRenderableProp(node, name, value, prev)
  }
}

export interface ApplyRenderablePropsOptions {
  skipKeys?: ReadonlySet<string>
}

export function applyRenderableProps(
  node: BaseRenderable,
  prevProps: Record<string, unknown>,
  nextProps: Record<string, unknown>,
  options?: ApplyRenderablePropsOptions,
): Record<string, unknown> {
  const skipKeys = options?.skipKeys
  const isImage = node instanceof ImageRenderable

  for (const key of Object.keys(prevProps)) {
    if (key === "children" || skipKeys?.has(key)) continue
    const prevValue = prevProps[key]
    if (prevValue !== undefined && (!(key in nextProps) || nextProps[key] === undefined)) {
      if (key === "ref") continue
      applyRenderableProp(node, key, undefined, prevValue)
    }
  }

  const deferredKeys: string[] = []

  for (const key of Object.keys(nextProps)) {
    if (key === "children" || skipKeys?.has(key)) continue
    if (isImage && (key === "source" || key === "crop")) {
      deferredKeys.push(key)
      continue
    }
    const nextValue = nextProps[key]
    const prevValue = prevProps[key]
    if (key === "ref") {
      if (nextValue !== prevValue && typeof nextValue === "function") {
        ;(nextValue as (el: BaseRenderable) => void)(node)
      }
      continue
    }
    if (nextValue !== prevValue) {
      applyRenderableProp(node, key, nextValue, prevValue)
    }
  }

  if (deferredKeys.length > 0) {
    // Apply `source` before `crop` on ImageRenderable so crop checks run against the assigned source.
    deferredKeys.sort((a, b) => (a === "source" && b === "crop" ? -1 : a === "crop" && b === "source" ? 1 : 0))
    for (const key of deferredKeys) {
      const nextValue = nextProps[key]
      const prevValue = prevProps[key]
      if (nextValue !== prevValue) {
        applyRenderableProp(node, key, nextValue, prevValue)
      }
    }
  }

  const snapshot: Record<string, unknown> = {}
  for (const key of Object.keys(nextProps)) {
    if (key === "children" || skipKeys?.has(key)) continue
    snapshot[key] = nextProps[key]
  }
  return snapshot
}
