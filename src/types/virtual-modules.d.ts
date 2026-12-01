import "@ember/modifier/on"
import type { ComponentSignatureArgs } from "@glint/template/-private/signature"
import type { OnModifier as GlintOnModifier } from "@glint/ember-tsc/-private/intrinsics/on"

declare module "@glimmer/component" {
  export default interface Component<S = unknown> {
    readonly args: Readonly<ComponentSignatureArgs<S>["Named"]>
    readonly isDestroying: boolean
    readonly isDestroyed: boolean
    willDestroy(): void
  }
}

declare module "@ember/modifier/on" {
  export interface OnModifier extends GlintOnModifier {}
}
