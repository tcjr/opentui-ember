# @opentui/ember

Modern Ember.js (`.gjs` / `.gts`) renderer for [OpenTUI](https://github.com/anomalyco/opentui).

Author terminal UIs with Glimmer single-file `<template>` components, `@tracked` / `@cached` autotracking, `@glimmer/component`, `@ember/modifier`, and full template-aware TypeScript checking via `@glint/ember-tsc`, running headlessly in both **Bun** and **Node.js 26+**.

## Installation

```bash
bun install ember-source@^7.4.2 @glimmer/component@^2.2.1 @opentui/ember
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
preload = ["@opentui/ember/preload"]
```

### 3. Write an App (`app.gts`)

```gts
import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { hash } from "@ember/helper"
import { Box, Text, render, useKeyboard, useRenderer } from "@opentui/ember"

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
      <Text @bold={{true}}>OpenTUI + Ember</Text>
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
bun --preload @opentui/ember/preload app.gts
```

**Node.js 26+ (direct `.gjs` / `.gts` execution via ESM loader hook):**

```bash
node --experimental-ffi --import @opentui/ember/node-loader app.gts
```

**Bundling with `Bun.build`:**

```ts
import emberPlugin from "@opentui/ember/bun-plugin"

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
- `testRender(Component, testRendererOptions?, renderOptions?)` — Creates a headless test renderer (`@opentui/core/testing`), mounts the component, awaits `settled()`, and returns the test setup with `settled` and `unmount`. (Also exported from `@opentui/ember/test-utils`.)
- `settled()` — Awaits Glimmer's `renderSettled()` so tracked mutations flush to OpenTUI renderables.
- `OpenTUIOwner` / `RendererService` (`@service("opentui-renderer")`) / `getRenderer(target)` / `getRenderContext(target)` — Ember Owner & DI integration scoped per root.

### Components

Capitalized strict-mode components support typed `@args`, `...attributes`, Ember modifiers (`{{on}}`, `{{ref}}`, `{{onKey}}`, `{{onResize}}`), and block `{{yield}}`:

- **Layout & Display:** `Box`, `Text`, `ScrollBox`, `AsciiFont`, `Image`, `Video`, `TimeToFirstDraw`
- **Input:** `Input`, `Textarea`, `Select`, `TabSelect`
- **Code & Diff:** `Code`, `LineNumber`, `Diff`, `Markdown`
- **Text Modifiers (inside `<Text>`):** `Span`, `B`, `Strong`, `I`, `Em`, `U`, `Br`, `A` (`@href`)
- **Composition & Boundaries:**
  - `Portal` (`@mount={{target}}`, `@ref={{...}}`) — Renders block content into a different OpenTUI renderable container using Glimmer `{{#in-element}}`.
  - `Dynamic` (`@component={{...}}`, `@props={{...}}`) — Dynamically renders a component class/template or registered catalogue tag name.
  - `ErrorBoundary` (`@component={{...}}`, `@args={{...}}`, `@fallback={{...}}` or `<:fallback as |error reset|>`) — Renders `@component` in an isolated sub-root boundary and renders fallback UI on error.

Lowercase intrinsic tags (`<box>`, `<text>`, `<span>`, `<b>`, etc.) are also supported in `<template>` blocks via the headless `OpenTUIDocument` facade.

### Custom Components (`extend` / `getComponentCatalogue`)

```ts
import { extend, createRenderableComponent, getComponentCatalogue } from "@opentui/ember"
// or from "@opentui/ember/components"
```

Register custom `Renderable` subclasses with `extend({ myWidget: MyWidgetRenderable })` and wrap them for typed strict-mode `<template>` usage with `createRenderableComponent("myWidget")`.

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
- `onAnimationTick(this, fpsOrGetter, callback, options?)` / `useAnimationTick(...)` — Reactive animation tick bound to the renderer clock (`undefined` pauses).
- `useTimeline(this, options?)`
- Template modifiers for template-only components: `{{on event handler}}`, `{{ref callback}}`, `{{onKey handler}}`, `{{onResize callback}}`.

### Plugin Slots & Scrollback

- `Slot`, `createSlot`, `createEmberSlotRegistry`, `createTreeSlot` — Typed Ember plugin slots backed by `@opentui/core`'s `SlotRegistry` and `SlotTree`.
- `createScrollbackWriter(target, options?)`, `writeEmberToScrollback(renderer, target, options?)` — Offscreen scrollback commit helpers with tracked snapshot dimensions.
