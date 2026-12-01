import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import type Owner from "@ember/owner"
import { precompileTemplate } from "@ember/template-compilation"
import { tracked } from "@glimmer/tracking"
import type { ErrorBoundaryProps, ErrorBoundarySignature } from "../types/components.js"
import { isEmberComponent, SubRootMount } from "./sub-root.js"

const errorBoundaryTemplate = precompileTemplate(
  `{{#if this.error}}
  {{#if (has-block "fallback")}}
    {{yield this.error this.reset to="fallback"}}
  {{else if this.fallbackComponent}}
    <this.fallbackComponent @error={{this.error}} @reset={{this.reset}} />
  {{else if this.fallbackText}}
    <opentui-box flexDirection="column" padding={{2}}>
      <opentui-text fg="red">{{this.fallbackText}}</opentui-text>
    </opentui-box>
  {{else}}
    <opentui-box flexDirection="column" padding={{2}}>
      <opentui-text fg="red">{{this.defaultErrorMessage}}</opentui-text>
    </opentui-box>
  {{/if}}
{{else if @component}}
  <SubRootMount
    @component={{@component}}
    @args={{@args}}
    @attempt={{this.attempt}}
    @onError={{this.handleSubRootError}}
  />
{{else}}
  {{yield}}
{{/if}}`,
  {
    strictMode: true,
    scope: () => ({ SubRootMount }),
  },
)

export class ErrorBoundary<TArgs extends Record<string, unknown> = Record<string, unknown>> extends Component<
  ErrorBoundarySignature<TArgs>
> {
  @tracked public error: Error | null = null
  @tracked public attempt = 0

  constructor(owner: Owner, args: ErrorBoundaryProps<TArgs>) {
    super(owner, args)
  }

  public handleSubRootError = (error: Error): void => {
    this.error = error
    this.args.onError?.(error)
  }

  public reset = (): void => {
    this.error = null
    this.attempt += 1
  }

  private get resolvedFallbackValue(): unknown {
    const fb = this.args.fallback
    if (!fb) return undefined
    if (isEmberComponent(fb)) {
      return fb
    }
    if (typeof fb === "function" && this.error) {
      return (fb as (error: Error, reset: () => void) => unknown)(this.error, this.reset)
    }
    return fb
  }

  public get fallbackComponent(): any {
    const resolved = this.resolvedFallbackValue
    return isEmberComponent(resolved) ? resolved : null
  }

  public get fallbackText(): string | null {
    const resolved = this.resolvedFallbackValue
    if (resolved === undefined || resolved === null || isEmberComponent(resolved)) {
      return null
    }
    return String(resolved)
  }

  public get defaultErrorMessage(): string {
    const err = this.error
    if (!err) return ""
    return err.stack || err.message
  }

  static {
    setComponentTemplate(errorBoundaryTemplate, this)
  }
}

export type { ErrorBoundaryProps }
