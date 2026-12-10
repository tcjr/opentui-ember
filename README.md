# opentui-ember

Modern Ember.js (`.gjs` / `.gts`) renderer for [OpenTUI](https://github.com/anomalyco/opentui).

Author terminal UIs with Glimmer single-file `<template>` components, `@tracked` / `@cached` autotracking, `@glimmer/component`, `@ember/modifier`, and full template-aware TypeScript checking via `@glint/ember-tsc`, running headlessly in both **Bun** and **Node.js 26+**.

## Quick Start

Scaffold a new Node.js 26+ / pnpm app with [`create-opentui-ember`](./packages/create-opentui-ember/):

```bash
pnpm create opentui-ember my-app
cd my-app
pnpm start
```

## Installation

```bash
bun install ember-source@^7.4.2 @glimmer/component@^2.2.1 opentui-ember
```

Or with npm:

```bash
npm install ember-source@^7.4.2 @glimmer/component@^2.2.1 opentui-ember
```

For TypeScript / `.gts` template checking:

```bash
bun install -d @glint/ember-tsc @glint/template typescript
```

## Usage

### 1. Configure `tsconfig.json` (for `.gts` / Glint)

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "types": ["ember-source/types"],
    "experimentalDecorators": true,
    "verbatimModuleSyntax": true,
    "strict": true,
    "noEmit": true
  },
  "glint": {
    "environment": ["ember-template-imports"]
  }
}
```

Run type-checking with:

```bash
bunx ember-tsc --noEmit
```

### 2. Configure `bunfig.toml` (for Bun)

```toml
preload = ["opentui-ember/preload"]
```

### 3. Write an App (`app.gts`)

```gts
import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { hash } from "@ember/helper"
import { B, Box, Text, render, useKeyboard, useRenderer } from "opentui-ember"

export default class App extends Component {
  @tracked count = 0

  constructor(owner: unknown, args: Record<string, never>) {
    super(owner, args)
    const renderer = useRenderer(this)
    useKeyboard(this, (key) => {
      if (key.name === "space" || key.name === "up") {
        this.count++
      } else if (key.name === "q") {
        renderer.destroy()
      }
    })
  }

  <template>
    <Box @flexDirection="column" @style={{hash border=true padding=1 width=36 height=7}}>
      <Text><B>OpenTUI + Ember</B></Text>
      <Text>Count: {{this.count}} (press space, q to quit)</Text>
    </Box>
  </template>
}

await render(App)
```

### 4. Run in Bun or Node.js

**Bun (direct `.gjs` / `.gts` execution):**

```bash
bun app.gts
# or without bunfig.toml:
bun --preload opentui-ember/preload app.gts
```

**Node.js 26+ (direct `.gjs` / `.gts` execution via ESM loader hook):**

```bash
node --experimental-ffi --import opentui-ember/node-loader app.gts
```

> **Use `.gts` / `.gjs` for any module with decorators, not only components.**
> The Node loader compiles only `.gjs` and `.gts` files. Plain `.ts` files go through Node's built-in type stripping, which removes type annotations but does not compile anything else, and plain `.js` files run as is. In a `.ts` or `.js` file, these fail at runtime even though `ember-tsc` accepts them:
>
> - decorators such as `@tracked`, `@cached` and `@service` (Node reports `SyntaxError: Invalid or unexpected token`)
> - TypeScript syntax that Node cannot simply erase, such as constructor parameter properties (`constructor(readonly store: Store)`), `enum` and `namespace` (Node reports `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`)
>
> So a tracked state class such as a store needs a `.gts` (or `.gjs`) file even when it has no `<template>`. Modules with only type annotations can stay `.ts`. Bun compiles decorators in `.ts` files itself, so code that runs under Bun can still fail under Node.

**Bundling with `Bun.build`:**

```ts
import emberPlugin from "opentui-ember/bun-plugin"

await Bun.build({
  entrypoints: ["./app.gts"],
  target: "bun",
  outdir: "./build",
  plugins: [emberPlugin],
})
```

## API Reference

### Runtime & Testing

- `render(Component, rendererOrConfig?, options?)` — Mount an Ember component tree into a `CliRenderer` (or create one from config). Resolves after initial `settled()`. Destroying the renderer synchronously tears down the Ember root.
- `createRoot(renderer)` — Returns `{ render(Component, args?), unmount() }`.
- `testRender(Component, testRendererOptions?, renderOptions?)` — Creates a headless test renderer (`@opentui/core/testing`), mounts the component, awaits `settled()`, and returns the test setup with `settled` and `unmount`. (Also exported from `opentui-ember/test-utils`.)
- `settled()` — Awaits Glimmer's `renderSettled()` so tracked mutations flush to OpenTUI renderables.
- `OpenTUIOwner` / `RendererService` (`@service("opentui-renderer")`) / `getRenderer(target)` / `getRenderContext(target)` — Ember Owner & DI integration scoped per root.

### Components

Capitalized strict-mode components support typed `@args`, `...attributes`, Ember modifiers (`{{on}}`, `{{ref}}`, `{{onKey}}`, `{{onResize}}`), and block `{{yield}}`:

- **Layout & Display:** `Box`, `Text`, `ScrollBox`, `AsciiFont`, `Image`, `Video`, `TimeToFirstDraw`
- **Input:** `Input`, `Textarea`, `Select`, `TabSelect`, `Slider` (`@orientation` is required)
- **Code & Diff:** `Code`, `LineNumber`, `Diff`, `Markdown`
- **Text Modifiers (inside `<Text>`):** `Span`, `B`, `Strong`, `I`, `Em`, `U`, `Br`, `A` (`@href`)
- **Portals & Dynamic Composition:**
  - `Portal` (`@mount={{target}}`, `@ref={{...}}`) — Renders block content into a different OpenTUI renderable container using Glimmer `{{#in-element}}`.
  - Use Ember's built-in `{{component}}` helper and `(element ...)` helper for dynamic component or tag rendering.

### Event Handling (`{{on}}`)

All OpenTUI component events use Ember's `{{on}}` modifier, imported from `opentui-ember` rather than passed as `@on*` component arguments or Solid-style `on:*` props:

```gts
import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { hash } from "@ember/helper"
import type { ContentChangeEvent, CursorChangeEvent, MouseEvent, SelectOption, SubmitEvent } from "@opentui/core"
import { Box, Input, on, Select, Textarea } from "opentui-ember"

export default class Form extends Component {
  @tracked value = ""

  options: SelectOption[] = [
    { name: "Alpha", description: "First option" },
    { name: "Beta", description: "Second option" },
  ]

  handleInput = (value: string) => {
    this.value = value
  }

  handleSubmit = (value: string) => {
    // Submitted input value
  }

  handleContentChange = (event: ContentChangeEvent) => {
    // Textarea content updated
  }

  handleCursorChange = (event: CursorChangeEvent) => {
    // Textarea cursor moved
  }

  handleTextareaSubmit = (event: SubmitEvent) => {
    // Textarea submitted
  }

  handleSelect = (index: number, option: SelectOption | null) => {
    // Selection changed or item selected
  }

  handleFirstClick = (event: MouseEvent) => {
    // Runs only once
  }

  <template>
    <Box @style={{hash flexDirection="column" padding=1}} {{on "mousedown" this.handleFirstClick once=true}}>
      <Input @value={{this.value}} {{on "input" this.handleInput}} {{on "submit" this.handleSubmit}} />
      <Textarea
        {{on "content-change" this.handleContentChange}}
        {{on "cursor-change" this.handleCursorChange}}
        {{on "submit" this.handleTextareaSubmit}}
      />
      <Select @options={{this.options}} {{on "change" this.handleSelect}} {{on "select" this.handleSelect}} />
    </Box>
  </template>
}
```

#### Why `import { on } from "opentui-ember"`?

Always import `on` from `opentui-ember` instead of relying on Ember's built-in DOM `on` keyword (or `@ember/modifier`). At runtime it delegates to Ember's `on` modifier, but its Glint signature types event names and listener parameters against OpenTUI renderables (e.g., `string`, `MouseEvent`, `KeyEvent`, `PasteEvent`, `SelectOption | null`, `SubmitEvent`) rather than browser DOM `Event`.

Pass `once=true` to automatically remove a listener after its first invocation: `{{on "mousedown" this.handleClick once=true}}`.

#### Supported Events

Event names follow DOM-style lowercase for pointer, keyboard, form, and media events, and kebab-case for OpenTUI custom events (underlying core `EventEmitter` names such as `enter`, `selectionChanged`, and `itemSelected` also pass through):

| Target                                                                                                                                                                                                                | Event                                                                                                                          | Handler Parameters                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| **All Renderables** (`Box`, `Text`, `Input`, `Textarea`, `Select`, `TabSelect`, `ScrollBox`, `Code`, `Diff`, `Markdown`, `Image`, `Video`, `AsciiFont`, `LineNumber`, `Slider`, `TimeToFirstDraw`, custom components) | `mouse`, `mousedown`, `mouseup`, `mousemove`, `mousedrag`, `mousedragend`, `mousedrop`, `mouseover`, `mouseout`, `mousescroll` | `(event: MouseEvent)`                                    |
|                                                                                                                                                                                                                       | `keydown`                                                                                                                      | `(event: KeyEvent)`                                      |
|                                                                                                                                                                                                                       | `paste`                                                                                                                        | `(event: PasteEvent)`                                    |
|                                                                                                                                                                                                                       | `focused`, `blurred`, `destroyed`, `layout-changed`, `resize`, `size-change`, `lifecycle-pass`                                 | `()`                                                     |
|                                                                                                                                                                                                                       | `resized`                                                                                                                      | `(size: { width: number; height: number })`              |
| **`Input`**                                                                                                                                                                                                           | `input`, `change`, `submit` _(preferred; aliases `enter`)_, `enter`                                                            | `(value: string)`                                        |
| **`Textarea`** _(and `EditBufferRenderable`s including `Input`)_                                                                                                                                                      | `content-change`                                                                                                               | `(event: ContentChangeEvent)`                            |
|                                                                                                                                                                                                                       | `cursor-change`                                                                                                                | `(event: CursorChangeEvent)`                             |
|                                                                                                                                                                                                                       | `traits-changed`                                                                                                               | `(value: EditorTraits, prev: EditorTraits)`              |
|                                                                                                                                                                                                                       | `line-info-change`                                                                                                             | `()`                                                     |
| **`Textarea`**                                                                                                                                                                                                        | `submit`                                                                                                                       | `(event: SubmitEvent)`                                   |
| **`Text` / `Code`** (`TextBufferRenderable`)                                                                                                                                                                          | `line-info-change`                                                                                                             | `()`                                                     |
| **`Select`**                                                                                                                                                                                                          | `change` _(preferred; aliases `selectionChanged`)_, `select` _(preferred; aliases `itemSelected`)_                             | `(index: number, option: SelectOption \| null)`          |
| **`TabSelect`**                                                                                                                                                                                                       | `change` _(preferred; aliases `selectionChanged`)_, `select` _(preferred; aliases `itemSelected`)_                             | `(index: number, option: TabSelectOption \| null)`       |
| **`Image`**                                                                                                                                                                                                           | `load`                                                                                                                         | `(image: NativeImage)`                                   |
|                                                                                                                                                                                                                       | `error`                                                                                                                        | `(error: unknown)`                                       |
| **`Video`**                                                                                                                                                                                                           | `ready`                                                                                                                        | `(metadata: VideoMetadata)`                              |
|                                                                                                                                                                                                                       | `error`                                                                                                                        | `(error: Error)`                                         |
|                                                                                                                                                                                                                       | `seek`, `timeupdate`                                                                                                           | `(time: number)`                                         |
|                                                                                                                                                                                                                       | `play`, `pause`, `end`                                                                                                         | `()`                                                     |
| **`Slider`** / **`ScrollBar`** _(`ScrollBar` via `createRenderableComponent`)_                                                                                                                                        | `change`                                                                                                                       | `({ value: number })` / `({ position: number })`         |
| **`EmbeddedTerminal`** _(extended core renderable)_                                                                                                                                                                   | `data`                                                                                                                         | `(data: Uint8Array, source: EmbeddedTerminalDataSource)` |
|                                                                                                                                                                                                                       | `terminal-resize`                                                                                                              | `(cols: number, rows: number)`                           |
|                                                                                                                                                                                                                       | `screen-change`                                                                                                                | `()`                                                     |

#### Exceptions to `{{on}}`

One component intentionally retains `@on*` arguments:

- **`<Code @onHighlight={{...}} @onChunks={{...}}>`** — These are synchronous or asynchronous value-returning transform callbacks (`SimpleHighlight[] | undefined | Promise<...>` / `TextChunk[] | undefined | Promise<...>`), not void event listeners.

### Custom Components (`createRenderableComponent`)

Wrap any `Renderable` subclass in a strict-mode Ember component with `createRenderableComponent`:

```gts
import { createRenderableComponent } from "opentui-ember"
import { MyWidgetRenderable } from "./my-widget"

// `@args` are typed from MyWidgetRenderable's constructor options.
export const MyWidget = createRenderableComponent(MyWidgetRenderable)

export const Example = <template>
  <MyWidget @border={{true}} />
</template>
```

Ember creates the renderable before it applies the component's args, so the constructor receives only an `id`. If the constructor requires an option, give a placeholder with `constructorOptions`; the args then override it:

```gts
export const MyWidget = createRenderableComponent(MyWidgetRenderable, {
  constructorOptions: { mode: "compact" },
})
```

OpenTUI elements are only created through components. Lowercase tags such as `<box>` are not OpenTUI elements.

### Hooks & Modifiers

All lifecycle/input hooks accept a destroyable owner/component instance (`this`) and automatically unregister on component teardown via `@ember/destroyable`:

- `useRenderer(this)`
- `useKeyboard(this, handler, { release? })` / `useKeyHandler(this, handler, options?)`
- `usePaste(this, handler)`
- `onResize(this, callback)` / `useOnResize(this, callback)`
- `onFocus(this, callback)` / `useFocus(this, callback)`
- `onBlur(this, callback)` / `useBlur(this, callback)`
- `useSelectionHandler(this, handler)`
- `useTerminalDimensions(this)` — Returns tracked reactive `{ width, height }`.
- `onAnimationTick(this, fps, callback, options?)` / `useAnimationTick(...)` — Animation tick bound to the renderer clock (`undefined` or `<= 0` pauses); returns an `AnimationTickHandle` (`{ setFps(fps), stop() }`) for updating or stopping the rate.
- `useTimeline(this, options?)`
- Template modifiers (imported from `opentui-ember`): `{{on event handler once=true}}`, `{{ref callback}}`, `{{onKey handler}}`, `{{onResize callback}}`.

### Scrollback

- `createScrollbackWriter(target, options?)`, `writeEmberToScrollback(renderer, target, options?)` — Offscreen scrollback commit helpers with tracked snapshot dimensions.

## Examples

Build the package first (`bun run build`), then run any example in `examples/` with Bun or Node.js 26+:

```bash
# Run with Bun
bun examples/hello-ember.gts
bun examples/basic.gts

# Run with Node.js 26+
bun run example:node examples/hello-ember.gts
bun run example:node examples/basic.gts
```

## Development

Requires **Bun >= 1.3.14** (pinned at `1.4.1`) and **Node.js >= 26.4.0** (pinned at `26.13.0` in `.node-version`).

```bash
bun install
bun run build --ci
bun run typecheck
bun run test
bun run test:js:node
bun run test:dist --skip-build
bun run fmt:check
bun run lint:ci
```

## Publishing

The repository is configured for direct root-level npm publishing (`files`, `publishConfig`, and `prepack` in `package.json`):

```bash
bun run pack:check
npm publish
```
