import { capabilities, setModifierManager, type ModifierManager } from "@ember/modifier"
import type { ModifierLike } from "@glint/template"
import { OpenTUIElement } from "../dom/element.js"

interface TemplateArgs {
  positional: readonly unknown[]
  named: Record<string, unknown>
}

export type ApplyPropsModifier = abstract new <El extends Element = Element>() => InstanceType<
  ModifierLike<{
    Element: El
    Args: {
      Named: Record<string, unknown>
      Positional: [props?: Record<string, unknown>]
    }
  }>
>

interface ApplyPropsState {
  element: OpenTUIElement | null
}

function collectProps(args: TemplateArgs): Record<string, unknown> {
  const nextProps: Record<string, unknown> = {}
  const positionalProps = args.positional[0]
  if (typeof positionalProps === "object" && positionalProps !== null) {
    const record = positionalProps as Record<string, unknown>
    for (const key of Object.keys(record)) {
      nextProps[key] = record[key]
    }
  }
  const named = args.named
  for (const key of Object.keys(named)) {
    nextProps[key] = named[key]
  }
  return nextProps
}

const applyPropsModifierManager: ModifierManager<ApplyPropsState> = {
  capabilities: capabilities("3.22"),
  createModifier(): ApplyPropsState {
    return { element: null }
  },
  installModifier(state: ApplyPropsState, element: Element, args: TemplateArgs): void {
    if (element instanceof OpenTUIElement) {
      state.element = element
      element.applyProps(collectProps(args))
    }
  },
  updateModifier(state: ApplyPropsState, args: TemplateArgs): void {
    if (state.element) {
      state.element.applyProps(collectProps(args))
    }
  },
  destroyModifier(state: ApplyPropsState): void {
    state.element = null
  },
}

const applyPropsImpl = {}
setModifierManager(() => applyPropsModifierManager, applyPropsImpl)

export const applyProps = applyPropsImpl as unknown as ApplyPropsModifier
