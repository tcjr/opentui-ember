type NamedArgsFor<A> = keyof A extends "Named" | "Positional" ? (A extends { Named: infer N } ? N : {}) : A

type ComponentArgs<S> = [unknown] extends [S]
  ? {}
  : keyof S extends "Args" | "Element" | "Blocks"
    ? S extends { Args: infer A }
      ? NamedArgsFor<A>
      : {}
    : S

declare module "@glimmer/component" {
  export default interface Component<S = unknown> {
    readonly args: Readonly<ComponentArgs<S>>
    readonly isDestroying: boolean
    readonly isDestroyed: boolean
    willDestroy(): void
  }
}

export {}
