import { capabilities, setModifierManager } from "@ember/modifier"
import type { Arguments, ModifierManager } from "@glimmer/interfaces"
import type { ModifierLike } from "@glint/template"
import type { DirectInvokable, ModifierReturn } from "@glint/template/-private/integration"
import { OpenTUIElement } from "../dom/element.js"

type ApplyPropsModifierClass = abstract new <El extends Element = Element>() => InstanceType<
  ModifierLike<{
    Element: El
    Args: {
      Named: Record<string, unknown>
      Positional: [props?: Record<string, unknown>]
    }
  }>
>

type ApplyPropsModifierCall = DirectInvokable<
  <El extends Element>(element: El, props?: Record<string, unknown>, named?: Record<string, unknown>) => ModifierReturn
>

export interface ApplyPropsModifier extends ApplyPropsModifierClass, ApplyPropsModifierCall {}

interface ApplyPropsState {
  element: OpenTUIElement | null
}

function collectProps(args: Arguments): Record<string, unknown> {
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
  installModifier(state: ApplyPropsState, element: Element, args: Arguments): void {
    if (element instanceof OpenTUIElement) {
      state.element = element
      element.applyProps(collectProps(args))
    }
  },
  updateModifier(state: ApplyPropsState, args: Arguments): void {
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
