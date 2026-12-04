# OpenTUI & `@opentui/ember`: Comprehensive Architecture Overview

> **Target audience:** Experienced Ember.js developers (Octane / Polaris, `<template>` / `.gts` / `.gjs`, Glimmer VM, `@tracked` / autotracking, modifiers, `@ember/owner`, `@ember/destroyable`, `@glint/ember-tsc`).  
> **Repository snapshot:** Branch `ember` (public-API-only architecture). All technical claims, file paths, and API names below are verified directly against primary source files in this repository.

---

## Executive Summary (TL;DR)

**OpenTUI** is a terminal user interface (TUI) engine written in **Zig** (with Yoga flexbox compiled natively in C++ and exposed through a versioned C ABI in `packages/native/include/opentui.h`), wrapped by a portable **TypeScript core** (`@opentui/core`) that runs on both **Bun** and **Node.js 26+**, and paired with framework adapters for **React** (`@opentui/react`), **Solid** (`@opentui/solid`), **Rust** (`packages/rust`), and—newly added on the `ember` branch—**Ember.js** (`@opentui/ember`).

Unlike `@opentui/react` (which implements a custom `react-reconciler` host config) and `@opentui/solid` (which compiles JSX via `babel-preset-solid` with `generate: "universal"` directly onto `Renderable` objects), **`@opentui/ember` runs real `ember-source` (`^7.4.2`) and the real Glimmer VM headlessly in the terminal using 100% public Ember/Glimmer APIs**:

1. **Standard Ember 7 runtime (zero private internals):** Uses `@ember/renderer`'s public `renderComponent` (RFC #1099) and `renderSettled` (`packages/ember/src/runtime/mount.ts`). No `@ember/application`, no Router, no Embroider/Vite build required, and zero runtime monkey-patching of Ember, Glimmer, or Backburner internals.
2. **Headless DOM facade:** Satisfies Glimmer's `SimpleDocument` / DOM expectations with an in-memory `OpenTUIDocument` + `OpenTUIElement` + `OpenTUITextNode` + `OpenTUIComment` + `OpenTUIDocumentFragment` layer (`packages/ember/src/dom/`) that translates DOM mutations into `@opentui/core` `Renderable` tree operations.
3. **Zero-config `.gts` / `.gjs` execution in Bun & Node 26+:** Uses `content-tag` + `@babel/core` + `babel-plugin-ember-template-compilation` via a Bun preload plugin (`@opentui/ember/preload`), a Bun build plugin (`@opentui/ember/bun-plugin`), and a Node.js `node:module` `registerHooks` ESM loader (`@opentui/ember/node-loader`).
4. **Capitalized strict-mode components + Ember `{{on}}`:** Exports 22 capitalized renderable components (`<Box>`, `<Text>`, `<Input>`, `<Textarea>`, `<Select>`, `<ScrollBox>`, `<Code>`, `<Diff>`, `<Markdown>`, `<Image>`, `<Video>`, text modifiers `<B>`, `<Span>`, `<A>`, etc.) plus `<Portal>` (backed by public `{{#in-element}}`) and `<TimeToFirstDraw>`—all Glint-typed for `ember-tsc --noEmit`. All events route through Ember's `{{on}}` modifier (re-exported from `@opentui/ember` with OpenTUI event types) rather than React/Solid `@on*` props.

### Mental Model Translation: Browser Ember -> OpenTUI Ember

| Browser Ember Concept                                | OpenTUI Ember Equivalent                                                                                                | Primary Source                                                                |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Browser `document` & `HTMLElement`                   | `OpenTUIDocument` & `OpenTUIElement<T>` wrapping `@opentui/core` `Renderable`s                                          | `packages/ember/src/dom/document.ts`, `element.ts`                            |
| CSS Flexbox / Browser Layout                         | Yoga C++ flexbox compiled into `libopentui`, driven by `Renderable` props & `@style`                                    | `packages/native/src/yoga-bridge.cpp`, `packages/core/src/Renderable.ts`      |
| `Application.create()` + Router                      | `render(App, config?)` or `createRoot(renderer).render(App)` via `@ember/renderer`'s `renderComponent`                  | `packages/ember/src/runtime/mount.ts`                                         |
| Application `Owner` & `@service`                     | `OpenTUIOwner` per root with pre-registered `service:opentui-renderer` (`RendererService`)                              | `packages/ember/src/runtime/owner.ts`                                         |
| `@tracked` / `@cached` / `tracked(val)`              | Unchanged—real `@glimmer/tracking` (Ember 7 also supports standalone `tracked(0)` cells)                                | `packages/ember/examples/getting-started.gts`, `tests/reactivity.test.gjs`    |
| `{{on "click" fn}}` (DOM `Event`)                    | `import { on } from "@opentui/ember"` -> `{{on "mousedown" fn}}`, `{{on "input" fn}}`, `{{on "submit" fn}}`             | `packages/ember/src/hooks/modifiers.ts`, `dom/element.ts`                     |
| `window.requestAnimationFrame`                       | Shimmed via `setTimeout(..., 16)` in `shims.ts`; frame-synced animation uses `onAnimationTick` + `run()`                | `packages/ember/src/dom/shims.ts`, `hooks/lifecycle.ts`                       |
| Embroider / Vite + `content-tag`                     | `content-tag` + Babel in `ember-transform.ts` via Bun plugin (`preload`) or Node 26 `node-loader`                       | `packages/ember/scripts/ember-transform.ts`                                   |
| `{{#in-element}}` portals & `{{component}}`          | `<Portal @mount={{target}}>` wrapping `{{#in-element}}` with cross-scene guards; built-in `{{component}}` & `(element)` | `packages/ember/src/components/portal.ts`, `tests/portal.test.gts`            |
| `@ember/test-helpers` (`render`, `click`, `settled`) | `testRender(App)` + `mockInput` / `mockMouse` + `await settled()` + `await renderOnce()` + `captureCharFrame()`         | `packages/ember/src/testing.ts`, `packages/core/src/testing/test-renderer.ts` |

---

## Table of Contents

- [1. Monorepo Architecture & OpenTUI Ecosystem](#1-monorepo-architecture--opentui-ecosystem)
  - [1.1 Package Map](#11-package-map)
  - [1.2 End-to-End System Architecture](#12-end-to-end-system-architecture)
  - [1.3 Under the Hood: Core & Native Engine Primer](#13-under-the-hood-core--native-engine-primer)
- [2. Deep Dive: `@opentui/ember` End-to-End](#2-deep-dive-opentuiember-end-to-end)
  - [2.1 Compilation, Virtual Specifiers, Bun Plugin & Node 26 Loader](#21-compilation-virtual-specifiers-bun-plugin--node-26-loader)
  - [2.2 Runtime Bootstrap, Owner/DI & Reactivity Loop](#22-runtime-bootstrap-ownerdi--reactivity-loop)
  - [2.3 The Headless DOM Facade (`src/dom/`)](#23-the-headless-dom-facade-srcdom)
  - [2.4 Component Primitives & Prop System](#24-component-primitives--prop-system)
  - [2.5 Events, Modifiers & Destroyable Hooks](#25-events-modifiers--destroyable-hooks)
  - [2.6 Additional Primitives: `Portal` & Scrollback](#26-additional-primitives-portal--scrollback)
  - [2.7 TypeScript & Glint (`@glint/ember-tsc`)](#27-typescript--glint-glintember-tsc)
  - [2.8 Testing Architecture & Examples](#28-testing-architecture--examples)
- [3. Ember Idioms Scorecard](#3-ember-idioms-scorecard)
- [4. Comparison: `@opentui/ember` vs `@opentui/react`, `@opentui/solid`, `opentui-svelte` & `@opentui/core`](#4-comparison-opentuiember-vs-opentuireact-opentuisolid-opentui-svelte--opentuicore)
  - [4.1 Cross-Framework Architecture Matrix](#41-cross-framework-architecture-matrix)
  - [4.2 Case Study: Two DOM-Facade Architectures (`@opentui/ember` vs `slowsage/opentui-svelte`)](#42-case-study-two-dom-facade-architectures-opentuiember-vs-slowsageopentui-svelte)
  - [4.3 Core Architectural Trade-Offs](#43-core-architectural-trade-offs)
- [5. Actionable Insights, Technical Risks, Parity Gaps & Open Questions](#5-actionable-insights-technical-risks-parity-gaps--open-questions)
  - [5.1 Concrete Edge Cases, Bugs & Technical Risks in Source](#51-concrete-edge-cases-bugs--technical-risks-in-source)
  - [5.2 Monorepo & Feature Parity Gaps](#52-monorepo--feature-parity-gaps)
  - [5.3 Open Design Questions for Ember Maintainers](#53-open-design-questions-for-ember-maintainers)

---

## 1. Monorepo Architecture & OpenTUI Ecosystem

OpenTUI is a Bun workspace monorepo (`package.json`, `packageManager: "bun@1.4.1"`, `oxfmt` + `oxlint` for formatting/linting, Zig `0.17.1` for native builds, Node `>=26.4.0` for Node FFI parity). All published packages share a lockstep version (`0.9.12`).

### 1.1 Package Map

| Package                                   | Path                | Visibility          | Role                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------- | ------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@opentui/native`                         | `packages/native`   | Private             | Zig implementation (`src/opentui.zig`, `scene.zig`, `renderer.zig`, `buffer.zig`, `edit-buffer.zig`, `text-buffer.zig`, `yoga.zig`, `image.zig`, `video.zig`, `audio.zig`, `embedded-terminal/`), vendored Yoga C++, FFmpeg (decode-only), miniaudio, libwebp, and checked C ABI header `include/opentui.h` (ABI v2).                                                                                   |
| `@opentui/core`                           | `packages/core`     | Published           | TypeScript engine: portable `bun:ffi`/`node:ffi` bindings (`src/platform/ffi.ts`, `src/zig.ts`, generated `src/native-abi.generated.ts`), `CliRenderer` (`src/renderer.ts`), `NativeScene` (`src/NativeScene.ts`), `Renderable` hierarchy (`src/Renderable.ts`, `src/renderables/`), `KeyHandler`, `Timeline`, plugin `SlotRegistry`/`SlotTree`, `runtime-plugin`, and `TestRenderer` (`src/testing/`). |
| `@opentui/ember`                          | `packages/ember`    | Published (`dist/`) | **New on `ember` branch.** Public-API-only Ember 7 (`.gjs`/`.gts`) renderer, headless DOM facade, 22+ Glint-typed primitives, `{{on}}`/`{{ref}}`/`{{onKey}}`/`{{onResize}}` modifiers, hooks, `<Portal>`, scrollback writer, Bun plugin/preload, and Node 26 ESM loader.                                                                                                                                |
| `@opentui/react`                          | `packages/react`    | Published (`dist/`) | React 19 renderer using `react-reconciler` (`src/reconciler/host-config.ts`), JSX runtime, hooks, `ErrorBoundary`, plugin slots, and React DevTools bridge.                                                                                                                                                                                                                                             |
| `@opentui/solid`                          | `packages/solid`    | Published (`dist/`) | SolidJS 1.9 renderer using a custom universal renderer (`src/renderer/universal.js`, `src/reconciler.ts`), `babel-preset-solid` (`generate: "universal"`), hooks, `Portal`, `Dynamic`, plugin slots, scrollback writer, and Bun/Node parity.                                                                                                                                                            |
| `opentui` / `opentui-sys` / `opentui-ssh` | `packages/rust`     | Cargo workspace     | Rust crates linking `libopentui` directly via `opentui.h` (auto-generated `crates/opentui-sys/src/generated.rs` from `bun run generate:abi`).                                                                                                                                                                                                                                                           |
| `@opentui/keymap`                         | `packages/keymap`   | Published           | Standalone keybinding & command routing library (terminal & browser).                                                                                                                                                                                                                                                                                                                                   |
| `@opentui/qrcode`                         | `packages/qrcode`   | Published           | QR code encoder and `QRCodeRenderable` with `./react` and `./solid` subpaths (no `./ember` yet).                                                                                                                                                                                                                                                                                                        |
| `@opentui/ssh`                            | `packages/ssh`      | Published           | Serve OpenTUI apps over SSH via `ssh2` (includes React & Solid typecheck examples; no Ember example yet).                                                                                                                                                                                                                                                                                               |
| `@opentui/three`                          | `packages/three`    | Published           | Three.js WebGPU renderer targeting OpenTUI buffers.                                                                                                                                                                                                                                                                                                                                                     |
| `@opentui/examples`                       | `packages/examples` | Private             | Interactive demo showcase and standalone binary.                                                                                                                                                                                                                                                                                                                                                        |
| `@opentui/web`                            | `packages/web`      | Private             | Astro documentation website, API history tracker (`api/*.txt`), and AI agent skill validation.                                                                                                                                                                                                                                                                                                          |

**Cross-repo integration added on `main..ember`:** Commit `cefa03cd` wired `@opentui/ember` into root `package.json` (`build`, `test`, `publish:ember`), `scripts/npm-publish.ts`, `scripts/ci-changes.sh`, `.github/actions/extract-npm-packages/action.yml`, and CI workflows (`build-core.yml`, `build-native.yml`, `build-packages.yml`, `changes.yml`, `npm-latest-release.yml`).

### 1.2 End-to-End System Architecture

```mermaid
flowchart TD
    App["Ember App (.gts / .gjs components)"]
    Compiler["Transform Layer (content-tag + Babel + ember-template-compilation)"]
    Glimmer["Ember 7 Runtime & Glimmer VM (@ember/renderer, @glimmer/tracking, Backburner)"]
    Owner["OpenTUIOwner & RendererService (@ember/owner + @ember/destroyable)"]
    DOM["Headless DOM Facade (OpenTUIDocument, OpenTUIElement, OpenTUITextNode, OpenTUIComment)"]
    Core["@opentui/core (CliRenderer, NativeScene, Renderable Tree, KeyHandler, Timeline)"]
    FFI["Portable FFI Seam (packages/core/src/platform/ffi.ts -> bun:ffi or node:ffi)"]
    Native["@opentui/native (Zig Context/Session/Scene, Yoga C++ Layout, OptimizedBuffer, FFmpeg)"]
    TTY["Terminal PTY / SSH (VT ANSI, Kitty Graphics, Mouse SGR, Synchronized Output)"]

    App --> Compiler
    Compiler --> Glimmer
    Glimmer <--> Owner
    Glimmer -->|"DOM ops (createElement, insertBefore, setAttribute, addEventListener)"| DOM
    DOM -->|"Renderable mutations (add, remove, setRenderableProp, on/off)"| Core
    Core -->|"Staged scene ops & FFI calls"| FFI
    FFI -->|"ot_* C ABI v2 (opentui.h)"| Native
    Native -->|"Diffed VT escape sequences"| TTY
    TTY -->|"stdin key/mouse/paste/resize"| Core
    Core -->|"EventEmitter & callback properties"| DOM
    DOM -->|"{{on}} / {{onKey}} / hooks"| Glimmer
```

### 1.3 Under the Hood: Core & Native Engine Primer

To reason accurately about performance, layout, and event timing in `@opentui/ember`, an Ember developer only needs five mental landmarks from `@opentui/core` and `@opentui/native`:

1. **Retained Native Scene (`NativeScene` + `Renderable`):** Every UI element (`BoxRenderable`, `TextRenderable`, `InputRenderable`, etc. in `packages/core/src/renderables/`) is a JS wrapper around a native scene node handle (`SceneNodeHandle` in `packages/core/src/Renderable.ts`). Property writes (e.g. `box.width = 40`, `text.fg = "#ff0000"`) update the JS state, stage native layout/paint updates into `NativeScene` (`packages/core/src/NativeScene.ts`), and call `requestRender()`.
2. **Yoga Flexbox Lives in Native C++:** Yoga (`packages/native/src/yoga-bridge.cpp`, `yoga.zig`) is compiled into `libopentui`—not WASM. Layout convergence runs in Zig during native frame preparation (up to `maxLayoutRounds = 8` passes in `NativeScene.ts:43`).
3. **Two Separate Tree Worlds: Layout Nodes vs Text Nodes:** `Renderable` nodes participate in Yoga flexbox layout. Inside a `TextRenderable`, children must be `TextNodeRenderable`s (`SpanRenderable`, `BoldSpanRenderable`, `EmberTextNode`, etc.) attached via `TextRenderable.textNode` (`RootTextNodeRenderable` in `packages/core/src/renderables/Text.ts:54-65`). Text composition is deferred until a `lifecyclePass` (`TextRenderable.composeText`), which flattens `TextNodeRenderable` trees into styled `TextChunk[]` sent to the native `TextBuffer`. Placing non-whitespace text or text modifiers directly inside a `<Box>` is an error.
4. **Coalesced Frame Loop (`CliRenderer.requestRender`):** `CliRenderer` (`packages/core/src/renderer.ts:1889-1920`) does **not** repaint on every setter call. Mutations mark the scene dirty and schedule a frame respecting `targetFps` and native output backpressure (`Session.idle()`). `OptimizedBuffer` diffs cells in Zig and emits minimal VT escape sequences to stdout.
5. **Dual-Runtime Portable FFI:** `packages/core/src/platform/ffi.ts` abstracts over `bun:ffi` (numeric pointers) and Node 26 `--experimental-ffi` (`bigint` pointers), backed by ABI metadata auto-generated from `opentui.h` (`packages/core/src/native-abi.generated.ts`, checked by `bun run check:abi`).

---

## 2. Deep Dive: `@opentui/ember` End-to-End

### 2.1 Compilation, Virtual Specifiers, Bun Plugin & Node 26 Loader

Ember `.gjs`/`.gts` files require three transformations before JavaScript engines can execute them:

1. **Extract `<template>` tags** using `content-tag` (`Preprocessor`).
2. **Compile templates to Glimmer wire format** using `babel-plugin-ember-template-compilation/browser` fed with `ember-source`'s template compiler (`getEmberTemplateCompilerPath()`).
3. **Lower legacy decorators (`@tracked`, `@cached`, `@service`) and rewrite Ember virtual module specifiers** (`@glimmer/tracking`, `@ember/renderer`, `@ember/modifier`, etc.) to real package paths inside `ember-source/*`.

All of this lives in `packages/ember/scripts/ember-transform.ts`:

- **Virtual specifier map (`getEmberVirtualImportMap`, lines 44-97):** Dynamically reads `ember-source/package.json`'s `"ember-addon"."renamed-modules"` table (with a hardcoded fallback map) so `@ember/*` and `@glimmer/*` imports resolve directly to `ember-source/@ember/.../index.js` without needing Embroider or ember-cli's AMD loader.
- **Two-pass TypeScript handling (`prepareSourceAndBabelOptions`, lines 200-268):** For `.ts`/`.gts` files, Babel runs with `passPerPreset: true`: Pass 1 runs `babel-plugin-ember-template-compilation` + `recordCastCalls` (so TS-erased type casts in `import()`/`require()` aren't mistakenly rewritten) + `@babel/preset-typescript` (`allowDeclareFields: true`), and Pass 2 runs `@babel/plugin-proposal-decorators` (`{ legacy: true }`), `@babel/plugin-transform-class-static-block`, `@babel/plugin-transform-class-properties`, and `emberImportResolver`.

```mermaid
flowchart LR
    Src["Source File (.gts / .gjs / .ts / .js)"]
    CT["content-tag Preprocessor (gjs/gts only)"]
    B1["Babel Pass 1: ember-template-compilation + preset-typescript"]
    B2["Babel Pass 2: legacy decorators + class props + emberImportResolver"]
    Out["Plain ESM JS (targets: node 26, ember-source/* imports)"]

    BunPreload["Bun: @opentui/ember/preload (bunfig.toml) & bun-plugin"]
    NodeLoader["Node 26+: @opentui/ember/node-loader (node:module registerHooks)"]
    PkgBuild["Package Build: scripts/build.ts (dist/index.js & dist/index.bun.js)"]

    Src --> CT --> B1 --> B2 --> Out
    BunPreload -.->|"async transformEmberSource"| CT
    NodeLoader -.->|"sync transformEmberSourceSync"| CT
    PkgBuild -.->|"Bun.build + inlines @glimmer/component"| CT
```

**Three runtime consumption paths:**

- **Bun (`packages/ember/scripts/ember-plugin.ts`, `preload.ts`):** Registers a `BunPlugin` (`"bun-plugin-ember"`) via `bunfig.toml` (`preload = ["@opentui/ember/preload"]`) or `Bun.build({ plugins: [emberPlugin] })`. It intercepts:
  1. `node_modules/@glimmer/component/dist/*.js` (to rewrite `@glimmer/component`'s bare `@ember/*` imports!),
  2. any `.gjs`/`.gts` file (including inside `node_modules`), and
  3. workspace `.ts`/`.js` files that match the heuristic `/@(?:ember|glimmer)\//`, `/(?:^|[\s;{])@(?:tracked|cached|service|action)\b/m`, or `@ember/template-compil` (lines 72-84).
- **Node.js 26+ (`packages/ember/scripts/node-loader.ts`):** Uses Node's synchronous `registerHooks({ resolve, load })` from `node:module`. Calls `await mod.prepareEmberTransform()` once at module top-level, then runs `transformEmberSourceSync` in `load()`. Its `resolve()` hook also bridges `.js` -> `.ts` relative specifiers when running from source and redirects Ember virtual imports (`@ember/*`, `@glimmer/*`) to `ember-source/*`. Run with:
  ```bash
  node --experimental-ffi --import @opentui/ember/node-loader app.gts
  ```
- **Prebuilt npm distribution (`packages/ember/scripts/build.ts`):** Bundles `index.ts` into both `dist/index.js` (`target: "node"`) and `dist/index.bun.js` (`target: "bun"`). Crucially, lines 146-155 **intentionally do NOT mark `@glimmer/component` external**: inlining it through `createEmberTransformPlugin()` rewrites its virtual imports so `dist/index.js` runs in plain Node with zero loader. Bun-only subpaths (`./preload`, `./bun-plugin`, `./runtime-plugin-support`) ship explicit Node stub modules (`writeBunOnlyStub`) that throw a clear error in Node instead of failing on `import "bun"`.
- **Dynamic Runtime Plugin Support (`packages/ember/scripts/runtime-plugin-support-configure.ts`):** Mirrors `@opentui/solid` and `@opentui/react` by wiring `@opentui/core/runtime-plugin` so externally loaded plugins share the host's singletons for `@opentui/ember`, `@glimmer/component`, `@glimmer/tracking`, `@ember/renderer`, `@ember/owner`, etc. (avoiding duplicate-instance bugs when a compiled binary loads runtime plugins).

### 2.2 Runtime Bootstrap, Owner/DI & Reactivity Loop

**Mounting (`packages/ember/src/runtime/mount.ts`):**

- `render(component, rendererOrConfig?, options?)` creates a `CliRenderer` (if not supplied), calls `createRoot(renderer)`, mounts `component`, and awaits `settled()` (`renderSettled()` from `@ember/renderer`).
- `createRoot(renderer)` returns `{ render(component, args?), unmount() }`:
  1. Calls `engine.attach(renderer)` (attaches OpenTUI's `Timeline` engine) and subscribes `renderer.once(CliRenderEvents.DESTROY, onRendererDestroy)` so destroying the terminal renderer synchronously tears down the Ember tree.
  2. Instantiates `OpenTUIDocument(renderer)`, calls `installDOMShims(doc)`, wraps `renderer.root` in an `OpenTUIElement("opentui-root", renderer.root)`, and constructs `OpenTUIOwner(renderer, renderer, doc)`.
  3. **Destroy-during-mount guard (lines 126-155):** Temporarily wraps `renderer.destroy` during `renderComponent(...)` so if a component constructor synchronously calls `renderer.destroy()`, destruction is deferred until `renderComponent` finishes, preventing half-torn-down Glimmer state.
  4. Calls `@ember/renderer`'s public `renderComponent(component, { into: rootElement, owner, args })` (with `installDOMShims(doc)` placing `doc` on top of the live document stack so `BaseRenderer` binds to `doc` per `owner` without using private `env.document` options).
  5. **Re-rendering into an existing root (lines 111-124):** Destroys the previous `renderComponent` result inside `run(...)` (wrapped in `try ... finally`), clears `rootElement.innerHTML = ""`, flushes pending renderable destroys, and wraps a **fresh** `rootElement` so `ember-source`'s internal `RENDER_CACHE` does not retain a detached `firstNode` anchor.
  6. **Unmounting (lines 44-92):** Runs `result.destroy()` and `destroy(owner)` inside `@ember/runloop`'s `run()`, clears children, calls `doc.flushPendingDestroys()`, marks `doc.markDisposed()` if the renderer is destroyed, and pops `doc` from the global document stack inside `finally` blocks so throwing destructors never leak global shim state.

**Owner & DI (`packages/ember/src/runtime/owner.ts`):**

- `OpenTUIOwner` implements `@ember/owner`'s `Owner` interface (`register`, `hasRegistration`, `factoryFor`, `lookup`) backed by simple `Map`s.
- Pre-registers `"service:opentui-renderer"` as a non-instantiated singleton `RendererService` holding `{ renderer, renderContext, document }`.
- Components can inject it idiomatically via `@service("opentui-renderer")` (verified in `packages/ember/tests/destroy-crash.test.gts`) or access it via `useRenderer(this)` / `getRenderer(this)` / `getRenderContext(this)` / `getDocument(this)`.
- Any instantiated factory automatically gets `setOwner(instance, this)` and `associateDestroyableChild(this, instance)`.

**Reactivity & Frame Scheduling:**

```mermaid
sequenceDiagram
    participant Input as Terminal Input / Timer
    participant Core as CliRenderer / Renderable
    participant Ember as Component (@tracked state)
    participant BB as Backburner / Glimmer VM
    participant DOM as OpenTUIElement / OpenTUIDocument
    participant Native as NativeScene / Zig Renderer

    Note over Input,Native: Path A — Ordinary reactive mutation (keyboard, mouse, async)
    Input->>Core: stdin event (e.g. keypress / mousedown)
    Core->>Ember: listener runs (via {{on}} or useKeyboard)
    Ember->>Ember: mutates @tracked property (dirties tag)
    Ember->>BB: Ember schedules revalidation via shimmed requestAnimationFrame (setTimeout 16ms)
    BB->>DOM: Glimmer commits DOM ops (setProp / applyProps / textNode.data / insertBefore)
    DOM->>Core: updates Renderable setters & tree
    Core->>Native: requestRender() coalesces next native frame
    Native-->>Input: diffed VT bytes flushed to stdout

    Note over Input,Native: Path B — Animation tick (frame-synchronized)
    Core->>Ember: onAnimationTick fires on renderer clock
    Ember->>BB: wrapped in @ember/runloop run() -> synchronous flush
    BB->>DOM: Glimmer commits immediately on this frame
    DOM->>Core: Renderable props updated before native paint
    Core->>Native: painted on the exact same tick frame
```

### 2.3 The Headless DOM Facade (`src/dom/`)

Glimmer VM expects a browser-like DOM (`SimpleDocument` + `Element` + `Text` + `Comment` + `DocumentFragment`). `@opentui/ember` implements a lightweight, dependency-free headless DOM facade (`packages/ember/src/dom/`) rather than pulling in jsdom or happy-dom:

- **`OpenTUINode` (`node.ts`):** Doubly-linked sibling pointers (`_previousSibling`, `_nextSibling`) + `_childNodes[]` array, `parentNode`, `parentElement`, `ownerDocument`, `isConnected`.
- **`OpenTUIDocument` (`document.ts`):**
  - `createElement(tag)` looks the tag up in the private renderable registry (`registry.ts`), allocates a unique ID via `getNextId()`, and constructs `new Ctor(this.renderContext, { id })`. Tags that are not registered (including lowercase tags like `<box>`) throw `Unknown element`.
  - **Glimmer quirk handled explicitly (lines 111-114):** Glimmer's `DOMOperations` constructs a detached `"div"` (`uselessElement`) per renderer instance; `createBackingRenderable("div")` returns `null` rather than throwing `Unknown element`.
  - **Deferred microtask destruction (lines 64-97):** When Glimmer removes a child (`removeChild`), `OpenTUIDocument.schedulePendingDestroy(renderable)` queues `destroyRecursively()` on a microtask. If Glimmer immediately re-inserts the same node during a keyed `{{#each}}` reorder, `mountChildRenderable()` calls `cancelPendingDestroy(renderable)` so native editor/cursor/scroll state survives keyed moves untouched! (Verified in `tests/control-flow.test.gts:63` and `tests/native-editors.test.gts:74`.) For `ImageRenderable`, `source = undefined` is cleared before `destroyRecursively()` to cancel in-flight async loads.
- **`OpenTUIElement` (`element.ts`):**
  - Wraps a `BaseRenderable | null`, implements `insertBefore`, `appendChild`, `removeChild`, `setAttribute`/`removeAttribute`, `innerHTML`, `textContent`, `classList`, `addEventListener`/`removeEventListener`.
  - **Anchor calculation (`mountChildRenderable`, lines 585-634):** Because Glimmer inserts `OpenTUIComment` nodes and whitespace-only `OpenTUITextNode`s as structural bounds anchors (which have no backing `Renderable`), `mountChildRenderable` walks `childNode.nextSibling` until it finds the first sibling that has a mounted `Renderable` under `expectedParent` (`this.renderable.textNode` for `TextRenderable`, else `this.renderable`) and inserts at that exact index.
  - **Cross-scene rebinding (`rebindDocument`, lines 250-288):** If a freshly created, unmounted node is inserted into an element belonging to a different `nativeScene` (e.g., via `<Portal>`), it destroys the placeholder renderable and recreates it in the target scene while replaying cached props. Once mounted (or carrying children/listeners), moving across native scenes throws `"Cannot move renderables between native scenes"`.
- **`OpenTUITextNode` (`text-node.ts`):**
  - Lazily allocates an `EmberTextNode` (subclass of `TextNodeRenderable`) only when mounted inside a text container (`TextRenderable` or `TextNodeRenderable`) and non-empty.
  - **Template whitespace normalization (`normalizeTemplateText`, lines 26-31):** Static template whitespace (indentation/newlines around tags inside `<Text>`) is trimmed on initial render; whitespace-only text inside layout containers like `<Box>` stays in the DOM facade purely for Glimmer sibling anchoring without creating a renderable. Dynamic updates (`setData(..., true)`) preserve whitespace verbatim so `{{this.dynamicText}}` never loses leading/trailing newlines.
  - **Orphan text enforcement (`element.ts:532-540`, `text-node.ts:122-126`):** Non-whitespace text or text-modifier elements (`<Span>`, `<B>`, etc.) inserted outside `<Text>` throw immediately, matching React and Solid.
- **`shims.ts`:** Installs `Node`, `Element`, `HTMLElement`, `Text`, `Comment`, `DocumentFragment`, `requestAnimationFrame` (`setTimeout(..., 16)`), `cancelAnimationFrame`, and maintains a live `OpenTUIDocument[]` stack on `globalThis` (tagged with `Symbol.for("@opentui/ember/dom-document-shim")` and `Symbol.for("@opentui/ember/dom-document-stack")`) so out-of-order concurrent root unmounts never restore a disposed document.

### 2.4 Component Primitives & Prop System

**How capitalized components work (`packages/ember/src/components/create-renderable-component.ts`):**
Every capitalized primitive (`Box`, `Text`, `Input`, `Textarea`, `Select`, `TabSelect`, `Slider`, `ScrollBox`, `Code`, `Diff`, `Markdown`, `AsciiFont`, `LineNumber`, `Image`, `Video`, `TimeToFirstDraw`, `Span`, `Br`, `B`, `Strong`, `I`, `Em`, `U`, `A`) is generated by `createRenderableComponent(RenderableClass)` using a single shared strict-mode precompiled template:

```hbs
{{#let (element this.elementTagName) as |Tag|}}
  {{#if (has-block)}}
    <Tag {{applyProps this.args}} ...attributes>{{yield}}</Tag>
  {{else}}
    <Tag {{applyProps this.args}} ...attributes />
  {{/if}}
{{/let}}
```

Notice the elegance here:

- Glimmer only creates elements through `document.createElement(tagName)`, so `createRenderableComponent` registers the renderable class in a private registry (`packages/ember/src/dom/registry.ts`) under a generated tag name (e.g. `opentui-box`). `this.elementTagName` is that name, and `OpenTUIDocument.createBackingRenderable` maps it back to the class. The tag names are an internal detail, not a template API. The registry constructs each renderable with only an `id`, plus any `constructorOptions` passed to `createRenderableComponent` (each such call gets its own tag name); `Slider` uses this for `orientation`, which its constructor requires before `@orientation` is applied.
- All typed `@args` flow through the custom `{{applyProps this.args}}` Glimmer modifier (`packages/ember/src/components/apply-props.ts`), which snapshots `this.args` on install/update and delegates to `element.applyProps(...)` -> `applyRenderableProps(...)` (`packages/ember/src/utils/props.ts`).
- `...attributes` splattributes land directly on `<Tag>`, so **any Ember modifier** (`{{on}}`, `{{ref}}`, `{{onKey}}`, `{{onResize}}`, or user-authored modifiers) attaches to the underlying `OpenTUIElement`!
- HTML attributes passed through `...attributes` (e.g. `<Box id="x">`) are written via `OpenTUIElement.setAttribute()`, which coerces HTML string attributes (`"true"`/`"false"`/numbers/empty-string boolean attributes) via `coerceHtmlAttributeValue()` while preserving known string attributes (`STRING_ATTRS`).

**Prop application nuances (`packages/ember/src/utils/props.ts`):**

- Reuses `@opentui/core`'s shared `setRenderableProp` (`packages/core/src/renderables/props.ts`) for `focused`, `style` diffing, and standard property assignment.
- **Blocks event props (`isBlockedEventProp`, lines 93-101):** Silently ignores `on:*` (Solid-style) and `on[A-Z]*` props except the two value-returning transform callbacks `onHighlight` and `onChunks` on `<Code>`, enforcing that all event listeners go through `{{on}}`.
- **`ImageRenderable` ordering (lines 176-203):** Defers and sorts `source` before `crop` so crop validation runs against the newly assigned image source.
- **`TextTableRenderable` / `StyledText` awareness (lines 135-144):** Preserves structured `content` values for `TextTableRenderable` and `isStyledText(value)` instead of stringifying them.
- **Custom renderables:** `createRenderableComponent(MyWidgetRenderable)` wraps any `Renderable` subclass in a typed strict-mode Ember component, with `@args` inferred from its constructor options. There is no string-keyed catalogue or `extend()`. `<TimeToFirstDraw>` (`src/components/time-to-first-draw.ts`) uses the same public API.

### 2.5 Events, Modifiers & Destroyable Hooks

Recent commits `ec314441` ("Add TUI on modifier") and `e48d25ac` ("Refactor event handling") unified OpenTUI Ember's event story around Ember's idiomatic `{{on}}` modifier.

```mermaid
flowchart TD
    CoreEmit["Renderable EventEmitter (focused, blurred, resized, input, change, enter, selectionChanged, itemSelected, custom...)"]
    CoreProp["Renderable Callback Property (onMouseDown, onKeyDown, onPaste, onContentChange, onCursorChange, onSubmit, onLoad, onReady...)"]
    KeyInput["CliRenderer.keyInput (keypress, keyrelease, paste)"]
    RendererEvt["CliRenderer Events (resize, focus, blur, selection)"]

    Resolve["OpenTUIElement.resolveEventBinding()"]
    EmitterMap["Emitter Listener Map (wraps once=true, aliases submit->enter, change->selectionChanged, select->itemSelected)"]
    Bridge["Bridged Property Multiplexer (_bridgedProperties: single dispatcher -> N ordered listeners + once=true)"]

    OnMod["Template: {{on event handler once=true}}"]
    OnKeyMod["Template: {{onKey key? handler release=true}}"]
    OnResizeMod["Template/Hook: {{onResize fn scope='element'|'renderer'}}"]
    Hooks["Constructor Hooks: useKeyboard / usePaste / onResize / onFocus / onBlur / useSelectionHandler"]

    CoreEmit --> Resolve
    CoreProp --> Resolve
    Resolve -->|"kind: emitter"| EmitterMap --> OnMod
    Resolve -->|"kind: property"| Bridge --> OnMod
    KeyInput --> OnKeyMod
    KeyInput --> Hooks
    RendererEvt --> OnResizeMod
    RendererEvt --> Hooks
```

**Key event & modifier mechanics (`packages/ember/src/dom/element.ts`, `packages/ember/src/hooks/modifiers.ts`):**

1. **Why `import { on } from "@opentui/ember"`?** At runtime, `export const on = emberOn` (`modifiers.ts:428`) IS literally Ember's `@ember/modifier` `on`! Re-exporting it attaches a Glint `OpenTUIOnModifier` signature that infers exact OpenTUI event names and handler parameter tuples (`OpenTUIEventMapForElement<El>`) from the component's `Element: OpenTUIComponentElement<TRenderable>`, and restricts options to `{ once?: boolean }` (rejecting browser-only `passive`/`capture`).
2. **Bridging OpenTUI's two event models (`element.ts:44-142, 457-493`):** OpenTUI Core mixes Node `EventEmitter` events (`input`, `enter`, `selectionChanged`, `resized`) with single-callback properties (`onMouseDown`, `onKeyDown`, `onContentChange`, `Textarea.onSubmit`, `Image.onLoad`, `Video.onReady`). `OpenTUIElement.addEventListener` transparently normalizes both:
   - Maps friendly DOM/kebab names to core bindings (`submit` -> `enter` on `Input`, `onSubmit` property on `Textarea`; `change` -> `selectionChanged` and `select` -> `itemSelected` on `Select`/`TabSelect`; `mousedown` -> `onMouseDown`; `content-change` -> `onContentChange`, etc.).
   - For property-based events, installs a **multiplexing dispatcher** (`_bridgedProperties`) on the renderable so multiple `{{on "mousedown" ...}}` modifiers coexist in registration order, support `once=true`, and clear the property back to `undefined` when the last listener unmounts.
3. **Custom Modifiers (`packages/ember/src/hooks/modifiers.ts`):**
   - `{{ref this.captureRenderable}}`: Calls the callback with `element.renderable` (typed to the exact `Renderable` subclass, e.g. `BoxRenderable`).
   - `{{onKey this.handler}}` or `{{onKey "escape" this.quit release=true}}`: Subscribes directly to `renderer.keyInput` and cleans up on modifier destruction. Note: this is a **global** renderer-level keyboard subscription, not focus-scoped to the element it is attached to!
   - `{{onResize this.handler scope="element" | "renderer"}}`: **Hybrid function + modifier** (`setModifierManager` installed on a callable function, lines 279-284). Callable as `onResize(this, cb)` in JS or `{{onResize this.cb scope="element"}}` in templates.
4. **Destroyable Hooks (`packages/ember/src/hooks/lifecycle.ts`):**
   - Every hook accepts a destroyable target (`this`, the component instance) to resolve the `CliRenderer` via `getRenderer(target)` and automatically clean up via `registerDestructor(target, ...)`:
   - `useRenderer(this)`, `useKeyboard(this, cb, { release? })` (alias `useKeyHandler`), `usePaste(this, cb)`, `onResize(this, cb)` / `useOnResize`, `onFocus(this, cb)` / `useFocus`, `onBlur(this, cb)` / `useBlur`, `useSelectionHandler(this, cb)`, `useTerminalDimensions(this)` (returns `@tracked` `{ width, height }`), `onAnimationTick(this, fps, cb, opts?)` / `useAnimationTick` (returns `AnimationTickHandle` with `{ setFps(fps), stop() }`), and `useTimeline(this, opts?)`.

### 2.6 Additional Primitives: `Portal` & Scrollback

- **`<Portal @mount={{target}} @ref={{fn}}>` (`packages/ember/src/components/portal.ts`):**
  - Implemented on 100% public Ember APIs: renders `{{#in-element this.portalElement insertBefore=null}}{{yield}}{{/in-element}}` into a managed `BoxRenderable` container added to `target` (defaults to `renderer.root`).
  - Handles same-scene retargeting by moving the existing `BoxRenderable` container without tearing down Glimmer's `{{#in-element}}` subtree.
  - Matches Solid's native-scene contract: allows cross-scene retargeting only when the portal container is empty; throws `"Cannot retarget a Portal with existing nodes between native scenes"` otherwise (lines 70-72).
- **Dynamic Composition (Ember Built-ins):**
  - Instead of a custom `<Dynamic>` wrapper relying on private Glimmer currying APIs, `@opentui/ember` uses Ember's public built-in `{{component}}` helper and `(element ...)` helper directly (verified in `tests/portal.test.gts`).
- **Scrollback Writer (`packages/ember/src/scrollback.ts`):**
  - `createScrollbackWriter(ComponentOrFactory, options?)` and `writeEmberToScrollback(renderer, target, options?)` render an Ember component into an offscreen `BoxRenderable` snapshot for terminal scrollback output using public `renderComponent` (`@ember/renderer`) and `getComponentTemplate` (`@ember/component`).
  - Supports auto-height convergence (up to `MAX_AUTO_HEIGHT_PASSES = 4`) using a `@tracked` `SnapshotDimensions` object and synthetic `resize` emissions so components calling `useRenderer(this)` or `useTerminalDimensions(this)` converge to the measured snapshot height before final commit.

### 2.7 TypeScript & Glint (`@glint/ember-tsc`)

`@opentui/ember` treats template type-checking as a first-class invariant:

- `packages/ember/package.json` runs `ember-tsc --noEmit` in CI (`.github/workflows/build-core.yml:581-584`) and emits declarations via `ember-tsc -p tsconfig.build.json --declaration --emitDeclarationOnly` (`scripts/build.ts:219-226`).
- `packages/ember/src/types/elements.ts` defines `OmitEventProps<TOptions>` (strips void `on[A-Z]*` callbacks while preserving value-returning callbacks like `CodeOptions.onHighlight` / `onChunks`), `GetNonStyledProperties<TConstructor>`, `ComponentProps`, and the augmentable `OpenTUIComponents` interface.
- `packages/ember/src/types/components.ts` defines Glint `RenderableComponentSignature<TArgs, TRenderable, TBlocks>` where `Element: OpenTUIComponentElement<TRenderable>` (`OpenTUIElement<TRenderable> & Element`), enabling Glint to type-check `{{ref}}`, `{{on}}`, `{{onKey}}`, `{{onResize}}`, and `...attributes` against the exact backing renderable!
- `packages/ember/tests/typecheck.test.ts` runs real `ember-tsc` subprocesses against both a comprehensive positive `.gts` fixture and a negative `.gts` fixture with 20 `@glint-expect-error` and 4 `@ts-expect-error` assertions (verifying invalid prop types, removed `@on*` props, wrong `{{on}}` handler arg types, disallowed `passive=true`, and strict `Component<S>["args"]` checking).

### 2.8 Testing Architecture & Examples

- **Test helper (`packages/ember/src/testing.ts`, exported at `@opentui/ember/test-utils` and root):**
  ```ts
  const setup = await testRender(App, { width: 40, height: 10 })
  await setup.mockInput.typeText("hello")
  await setup.settled() // Flush Glimmer autotracking -> DOM facade -> Renderables
  await setup.renderOnce() // Run native Yoga layout + Zig paint into test buffer
  expect(setup.captureCharFrame()).toContain("hello")
  ```
  Notice the **two-step settle**: `await setup.settled()` flushes Ember/Glimmer reactivity to the `Renderable` tree, and `await setup.renderOnce()` steps OpenTUI's native layout & paint pass.
- **Test suites (16 test files in `packages/ember/tests/` + `src/dom/__tests__/dom-facade.test.ts`):**
  - **Bun runner (`bun test`):** Because Bun's native test discovery only matches `.test.{js,jsx,ts,tsx,mjs,cjs}`, `packages/ember/tests/gjs-gts-suites.test.ts` explicitly imports all 10 `.test.gts`/`.test.gjs` suites so `bun test` executes them via `bunfig.toml`'s preload.
  - **Node 26 runner (`bun run test:js:node` -> `scripts/test-node.ts`):** Compiles test suites with `Bun.build` + `createEmberTransformPlugin()`, bridges `bun:test` to `node:test` via `test-node-hook.mjs`, and runs Node 26 with `--permission --allow-ffi --experimental-ffi`.
  - **Packed npm consumer smoke test (`bun run test:dist` -> `scripts/test-packed-consumer.ts`):** Packs `@opentui/core` and `@opentui/ember` into tarballs, installs them in a fresh temp project, and verifies `ember-tsc --noEmit`, zero-loader Node execution of `dist/index.js`, raw `.gjs`/`.gts` execution under `node --import @opentui/ember/node-loader` and `bun --preload @opentui/ember/preload`, and Bun-only stub errors.
- **Examples (`packages/ember/examples/`):** 7 runnable `.gts` examples: `hello-ember.gts` (minimal template-only component), `getting-started.gts` (Ember 7 standalone `tracked(0)` cell + `{{onKey}}` + auto-imported `fn`), `basic.gts` (login form with `@tracked`, `useKeyboard`, `useRenderer`, `<Input>`, `{{on "input"}}`, `{{on "submit"}}`, styled text), `box.gts` (box borders/titles/alignment), `borders.gts` (border styles), `click-box.gts` (mouse `mousedown`/`mousemove`/`mouseout`), and `opacity.gts` (animated opacity with `onAnimationTick` `AnimationTickHandle.setFps()` and `{{#each}}`).

---

## 3. Ember Idioms Scorecard

### Idioms Employed Directly

| Idiom                                           | How It's Used                                                                                                                                                                  | Evidence                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `<template>` / `.gts` / `.gjs` strict mode      | Primary authoring format for apps, examples, and tests (both class & template-only components).                                                                                | `packages/ember/examples/*.gts`, `tests/*.test.gts`, `tests/reactivity.test.gjs` |
| `@glimmer/component`                            | Standard component base class (`this.args`, `willDestroy()`, `isDestroying`/`isDestroyed`).                                                                                    | `packages/ember/src/components/*.ts`, `examples/basic.gts`                       |
| `@tracked`, `@cached`, & Ember 7 `tracked(val)` | Full Glimmer autotracking—zero custom state primitives needed (even standalone `tracked(0)` cells work).                                                                       | `examples/getting-started.gts:11`, `tests/reactivity.test.gjs:40-52`             |
| `...attributes` & `{{yield}}`                   | All 22 renderable primitives forward `...attributes` and `{{yield}}`.                                                                                                          | `src/components/create-renderable-component.ts:9`                                |
| `{{on}}` & Custom Modifier Managers             | All renderable events use `{{on}}`; `{{applyProps}}`, `{{ref}}`, `{{onKey}}`, `{{onResize}}` use `@ember/modifier` `capabilities("3.22")` + `setModifierManager`.              | `src/hooks/modifiers.ts`, `src/components/apply-props.ts`                        |
| `@ember/destroyable`                            | Every hook (`useKeyboard`, `onAnimationTick`, `useTimeline`, etc.), `OpenTUIOwner`, and `Portal` cleans up via `registerDestructor` / `associateDestroyableChild` / `destroy`. | `src/hooks/lifecycle.ts`, `src/runtime/owner.ts`                                 |
| `@ember/owner` & `@service`                     | `OpenTUIOwner` implements `Owner`; `@service("opentui-renderer")` works out of the box.                                                                                        | `src/runtime/owner.ts`, `tests/destroy-crash.test.gts`                           |
| `@ember/renderer` (RFC #1099)                   | Uses official `renderComponent` and `renderSettled` instead of deprecated private `ApplicationInstance` internals.                                                             | `src/runtime/mount.ts:2, 139`                                                    |
| `{{#in-element}}` & `{{component}}`             | `<Portal>` delegates to Glimmer `{{#in-element}}`; built-in `{{component}}` helper works natively.                                                                             | `src/components/portal.ts:13`, `tests/portal.test.gts`                           |
| `@glint/ember-tsc`                              | Full template typechecking (`ComponentLike`, `ModifierLike`).                                                                                                                  | `src/types/components.ts`, `tests/typecheck.test.ts`                             |

### Idioms Adapted for OpenTUI

| Standard Ember Pattern                                            | Adaptation in `@opentui/ember`                                                                                         | Why                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Built-in `on` keyword / `@ember/modifier`                         | Re-exported `import { on } from "@opentui/ember"`                                                                      | Same runtime modifier, but replaces browser DOM `Event` types with OpenTUI renderable event maps (`string`, `MouseEvent`, `KeyEvent`, `SelectOption \| null`, etc.).                                                                   |
| Services / Resources (`ember-resources`) for side effects         | Constructor hooks taking `this` (`useKeyboard(this, cb)`, `useTerminalDimensions(this)`, `onAnimationTick(this, ...)`) | Mirrors `@opentui/react` and `@opentui/solid` API names while leveraging Ember's owner lookup (`getOwner(this)`) and `@ember/destroyable` cleanup without requiring a resource library.                                                |
| Separate JS helpers vs template modifiers                         | Hybrid `onResize` (both callable hook `onResize(this, cb)` AND modifier `{{onResize cb scope="element"}}`)             | Bridges React/Solid hook familiarity with Ember template ergonomics (`src/hooks/modifiers.ts:279-284`).                                                                                                                                |
| Native HTML elements (`<div>`, `<input>`)                         | Capitalized wrapper components (`<Box @border={{true}}>`) over an internal element with `{{applyProps this.args}}`     | HTML attributes in Glimmer stringify values; passing typed objects/booleans/numbers (`@options`, `@style={{hash ...}}`, `@focused={{true}}`) requires component `@args` rather than HTML attributes. Lowercase tags are not supported. |
| `@ember/test-helpers` (`setupRenderingTest`, `render`, `settled`) | `testRender(App)` + `await settled()` + `await renderOnce()` + `captureCharFrame()`                                    | No QUnit/browser DOM assertions; terminal testing requires driving `TestRenderer`'s `mockInput`/`mockMouse` and inspecting cell frames.                                                                                                |

### Idioms Intentionally Omitted or Not Yet Implemented

- **No `@ember/application` or `@ember/routing`:** Terminal apps are mounted directly via `renderComponent`; there is no Ember Router, URL/location service, or `App.create()` boot lifecycle.
- **No Ember Resolver / implicit service discovery:** `OpenTUIOwner` is a flat `Map`-based container—services are not auto-discovered by file path. (And currently there is no public hook to register custom services on the root `OpenTUIOwner` before mount—see Section 5.1.)
- **No Embroider / Vite / `ember-cli` build pipeline:** Direct execution via Bun preload or Node 26 `registerHooks` keeps CLI startup lightweight and matches `@opentui/solid`.
- **No classic Ember APIs (`EmberObject`, `@action`, mixins, `computed`, classic components):** Strictly Octane/Polaris (`@glimmer/component`, arrow-function event handlers, native getters + `@tracked`/`@cached`).
- **No SSR / FastBoot:** Not applicable to interactive TTYs (though offscreen snapshots exist via `createScrollbackWriter`).

---

## 4. Comparison: `@opentui/ember` vs `@opentui/react`, `@opentui/solid`, `opentui-svelte` & `@opentui/core`

To put `@opentui/ember`'s design choices in full context, it helps to compare it not only against OpenTUI's two first-party JS adapters (`@opentui/react` and `@opentui/solid`), but also against the community Svelte 5 proof-of-concept [`slowsage/opentui-svelte`](https://github.com/slowsage/opentui-svelte) (inspected at commit `358902a`), which independently chose a **DOM-shim architecture** to run an unmodified browser framework on `@opentui/core`.

### 4.1 Cross-Framework Architecture Matrix

| Dimension                                | `@opentui/core`                                             | `@opentui/react`                                                                                              | `@opentui/solid`                                                                                                           | `slowsage/opentui-svelte` (`358902a`)                                                                                                            | `@opentui/ember`                                                                                                                                                           |
| ---------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Rendering / Reconciliation**           | Imperative `Renderable` tree mutations                      | `react-reconciler` custom `HostConfig` (Fiber VDOM)                                                           | `solid-js` custom universal renderer (`createRenderer`) mutating `Renderable`s directly                                    | Real Svelte 5 client runtime (`mount`) mutating a **global singleton** DOM shim (`TUIDocument` -> `Renderable`s)                                 | Real Glimmer VM (`@ember/renderer`) mutating a **scoped per-root** headless DOM facade (`OpenTUIDocument` -> `Renderable`s)                                                |
| **Reactivity Model**                     | Manual setters + `requestRender()`                          | React state/hooks (re-render component functions + diff)                                                      | Fine-grained signals (`createSignal`/`createEffect`)                                                                       | Svelte 5 runes (`$state`, `$derived`, `$effect`) compiled to fine-grained `$.template_effect`                                                    | Glimmer autotracking (`@tracked`, `@cached`, Ember 7 `tracked(val)`)                                                                                                       |
| **Reactive Flush Timing**                | Synchronous setter -> coalesced `requestRender()`           | React scheduler + `resetAfterCommit` -> `requestRender()`; `flushSync` available                              | Synchronous signal writes -> immediate `Renderable` setter calls                                                           | Svelte 5 microtask effect scheduler -> direct `Renderable` property writes                                                                       | Async via shimmed `requestAnimationFrame` (`setTimeout(..., 16)`), or synchronous inside `run()` (used by `onAnimationTick`); `await settled()` in tests                   |
| **Compilation / Tooling**                | Standard TS (no compiler plugin)                            | Standard JSX (`jsx-runtime`) — no Babel plugin needed                                                         | `babel-preset-solid` (`generate: "universal"`) via Bun preload/plugin                                                      | 78-line Bun plugin calling `svelte/compiler` (`generate: "client"`, `fragments: "tree"`); **requires `bun --conditions=browser`**                | `content-tag` + `babel-plugin-ember-template-compilation` + legacy decorators via Bun preload/plugin **and** Node 26 ESM `registerHooks` loader                            |
| **Element Syntax & Catalogue**           | `new BoxRenderable(ctx, opts)`                              | Lowercase JSX: `<box>`, `<text>`, `<ascii-font>`, `<tab-select>`, `<line-number>` (22+ elements + `extend()`) | Lowercase JSX (snake_case): `<box>`, `<text>`, `<ascii_font>`, `<tab_select>`, `<line_number>` (22+ elements + `extend()`) | Standard HTML tags (`<div>`, `<span>`, `<p>`, `*`) **all mapped to `BoxRenderable`** (`src/dom.ts:458-469`); no widget catalogue or `extend()`   | **Capitalized strict-mode components** (`<Box>`, `<Text>`, `<AsciiFont>`, `<TabSelect>`, `<LineNumber>`) + `createRenderableComponent(RenderableClass)`; no lowercase tags |
| **Event Handling**                       | `node.on(...)` + callback props (`onMouseDown`, `onSubmit`) | Props (`onInput`, `onChange`, `onSubmit`, `onMouseDown`, etc.) via `setRenderableProp`                        | Props (`onInput`, `onMouseDown`) **plus** `on:customEvent` directive                                                       | Raw `this._renderable.on(event, handler)` only (`src/dom.ts:330-332`); no `removeEventListener`, no property-event bridge, no core event aliases | **Unified `{{on "event" handler once=true}}`** (blocks `@on*` & `on:*`, except `Code @onHighlight/@onChunks`) + `{{onKey}}`, `{{onResize}}`                                |
| **Context / DI**                         | Explicit `RenderContext` argument                           | `AppContext` (`React.createContext`)                                                                          | `RendererContext` / `RenderableContext` (`createContext`)                                                                  | Single module-global `globalRenderer` + `globalThis.__opentui_root` (`src/dom.ts:86`, `index.ts:34`)                                             | `OpenTUIOwner` (`@ember/owner`) + `RendererService` (`@service("opentui-renderer")`)                                                                                       |
| **Lifecycle & Cleanup**                  | Manual `on`/`off` + `destroy()`                             | React hooks + `createRoot().unmount()` on `DESTROY`                                                           | Solid `onMount`/`onCleanup` + `dispose()` on `destroy` + `process.nextTick` `destroyRecursively()`                         | No `unmount()`, no `DESTROY` listener, `TUINode.remove()` never calls `destroyRecursively()` (`index.ts:38`, `src/dom.ts:181-183`)               | Destroyable hooks (`useKeyboard(this, ...)`, etc.) + `unmount()` on `DESTROY` + microtask-deferred `destroyRecursively()`                                                  |
| **Template Typechecking**                | TypeScript                                                  | TypeScript JSX                                                                                                | TypeScript JSX                                                                                                             | None (`tsc` only on `.ts`; DOM strings lose enum/object types per `DOM_LIMITATIONS.md` #5)                                                       | Full template-aware Glint (`@glint/ember-tsc`) with positive & negative `@glint-expect-error` tests                                                                        |
| **`Portal` / Dynamic / `ErrorBoundary`** | N/A                                                         | `createPortal`, standard JSX dynamic, native React `ErrorBoundary`                                            | `<Portal>`, `<Dynamic>`, Solid `<ErrorBoundary>`                                                                           | None implemented                                                                                                                                 | `<Portal>` (public `{{#in-element}}`), built-in `{{component}}` & `(element)` (no `ErrorBoundary` or `<Dynamic>` to avoid private internals)                               |
| **Plugin Slots & Scrollback**            | Core `SlotRegistry`, `SlotTree`, `writeToScrollback`        | `Slot`, `createSlot`, `createTreeSlot` (no scrollback helper)                                                 | `Slot`, `createSlot`, `createTreeSlot`, `createScrollbackWriter`                                                           | None implemented                                                                                                                                 | `createScrollbackWriter` (plugin slots omitted to avoid private-internal monkey-patching)                                                                                  |
| **Runtime Portability & Dist Tests**     | Bun + Node 26 (`test:js:node`, `test:dist`)                 | Bun tests only                                                                                                | Bun + Node 26 (`test:js:node`, `test:dist`, no `./node-loader`)                                                            | Bun-only (`--conditions=browser` required; 3 unit tests in `index.test.ts`)                                                                      | Bun + Node 26 (`test:js:node`, `test:dist`, **plus** `./node-loader` export)                                                                                               |
| **Ecosystem Integrations**               | All packages                                                | `@opentui/qrcode/react`, `@opentui/ssh`, `link-opentui-dev.sh --react`, docs site                             | `@opentui/qrcode/solid`, `@opentui/ssh`, `link-opentui-dev.sh --solid`, docs site                                          | External standalone repo                                                                                                                         | None of `qrcode`, `ssh`, `link-opentui-dev.sh`, or `web` docs wired yet                                                                                                    |

### 4.2 Case Study: Two DOM-Facade Architectures (`@opentui/ember` vs `slowsage/opentui-svelte`)

Comparing `@opentui/ember` against [`slowsage/opentui-svelte`](https://github.com/slowsage/opentui-svelte) (commit `358902a`, ~571 LOC across `index.ts` and `src/dom.ts`) is uniquely instructive because **both frameworks face the exact same architectural constraint**: neither Svelte 5 nor Glimmer VM ships a Solid-style universal renderer or a React-style custom `HostConfig`, so both adapters bridge an unmodified browser-targeting runtime onto `@opentui/core` via a DOM facade.

Remarkably, `slowsage/opentui-svelte/analysis/DOM_LIMITATIONS.md` documents **10 verified limitations** of its pure DOM-shim approach—and comparing them one-by-one against `packages/ember/src/` shows how `@opentui/ember`'s design either solves them cleanly or still shares subtle exposure:

1. **Global DOM Pollution & Multi-Renderer Isolation (`opentui-svelte` Limitation #10):**
   - **`opentui-svelte` (`index.ts:9-20`, `src/dom.ts:86-97, 512-526`):** Installs a permanent, non-removable global `document` singleton (`export const document = new TUIDocument()`), a single mutable module-level `globalRenderer`, and `globalThis.__opentui_root`. Running two renderers concurrently or isolating parallel tests is impossible without overwriting global state.
   - **`@opentui/ember` (`src/runtime/mount.ts`, `src/dom/document.ts`, `src/dom/shims.ts`):** Allocates an isolated `new OpenTUIDocument(renderer)` per root and manages `globalThis.document` via a live `OpenTUIDocument[]` stack in `shims.ts` so `renderComponent(component, { into, owner, args })` binds each root's `BaseRenderer` to its own `OpenTUIDocument` using strictly public RFC #1099 options, and out-of-order concurrent root unmounts never expose a disposed document.

2. **Comments, Fragments & Text Nodes — Native Scene Overhead vs Virtual Facade Anchors:**
   - **`opentui-svelte` (`src/dom.ts:488-498`):**
     - `createComment()` allocates an invisible **`BoxRenderable`** (`new BoxRenderable(renderer, { id: "comment-N", visible: false })`) in the OpenTUI scene graph!
     - `createDocumentFragment()` likewise allocates an invisible **`BoxRenderable`** (`id: "fragment-N"`), which `TUINode.append()` special-cases by checking `id.startsWith("fragment-")` (`src/dom.ts:170`).
     - `createTextNode()` allocates a full **`TextRenderable`** for every text node—including whitespace separators like `" "` emitted by Svelte's `$.from_tree` (`examples/hello-svelte.js:29`).
     - `TUINode.cloneNode(deep)` (`src/dom.ts:218-229`) wraps the **exact same `this._renderable` reference** (`new (this.constructor)(this._renderable)`) instead of instantiating a fresh renderable, so mounting the same Svelte component twice collides on shared `Renderable` instances!
   - **`@opentui/ember` (`src/dom/comment.ts`, `fragment.ts`, `text-node.ts`, `element.ts:585-634`):**
     - `OpenTUIComment` and `OpenTUIDocumentFragment` live **exclusively in JS memory**—zero native Zig/Yoga nodes are ever allocated for Glimmer's structural bounds anchors. `OpenTUIElement.mountChildRenderable()` walks sibling pointers past comments and layout whitespace to find the exact native insertion index.
     - `OpenTUITextNode` lazily allocates an `EmberTextNode` (`TextNodeRenderable`) only when non-empty and inside a `<Text>` container, trims static template indentation (`normalizeTemplateText`), and throws on orphan text outside `<Text>`.

3. **HTML Tag Stringification vs Typed OpenTUI Primitives (`opentui-svelte` Limitations #3, #4, #5, #6):**
   - **`opentui-svelte` (`src/dom.ts:18-80, 395-443, 458-469`):** Maps all HTML tags (`div`, `span`, `p`, `*`) to `BoxRenderable`, maintains a hardcoded 45-key `DIRECT_MAPPINGS` allowlist, stubs 26 browser DOM properties (`checked`, `disabled`, `className`, `id`, media properties) into a dead `_props` bag that has zero rendering effect, loses all TypeScript type safety on attributes/styles, and exposes the `TUIElement` wrapper (not the `Renderable`) to Svelte's `bind:this`.
   - **`@opentui/ember` (`src/components/create-renderable-component.ts`, `apply-props.ts`, `src/utils/props.ts`, `src/types/`):** Breaks out of the DOM stringification trap by wrapping every renderable in a strict-mode Glint-typed Ember component (`<Box>`, `<Input>`, `<Select>`, `<Code>`, `<Image>`, etc.) whose `{{applyProps this.args}}` modifier receives **real typed JS values** (booleans, numbers, arrays, `RGBA`, `StyledText`, `SelectOption[]`, `@style={{hash ...}}`) directly from Glimmer without ever passing through `setAttribute` strings! And `{{ref this.capture}}` hands callers the actual typed `Renderable` subclass (`BoxRenderable`, `InputRenderable`, etc.) rather than `OpenTUIElement`.

4. **Event Handling & Memory Leaks (`opentui-svelte` Limitation #2 & Lifecycle):**
   - **`opentui-svelte` (`src/dom.ts:181-183, 330-336`, `index.ts:38-45`):** `addEventListener` forwards blindly to `this._renderable.on(event, handler)` with **no `removeEventListener`**, no mapping for OpenTUI's callback-property events (`onMouseDown`, `onKeyDown`, `Textarea.onSubmit`), no `unmount()` hook, and `TUINode.remove()` never destroys removed renderables (`destroyRecursively()` is never called).
   - **`@opentui/ember` (`src/dom/element.ts:44-142, 401-493`, `src/dom/document.ts:64-97`):** Implements paired `addEventListener`/`removeEventListener`, normalizes both `EventEmitter` events and single-slot callback properties via a multiplexing dispatcher (`_bridgedProperties`) with `once=true`, wires `CliRenderEvents.DESTROY` -> synchronous `unmount()`, and microtask-defers `destroyRecursively()` so keyed moves preserve native state while unmounted nodes free Zig/Yoga resources cleanly.

5. **Compilation & Runtime Flag Ergonomics (`scripts/svelte-plugin.ts` vs `packages/ember/scripts/`):**
   - **`opentui-svelte` (`scripts/svelte-plugin.ts:4-9, 23-65`):** Uses Svelte 5's built-in `compile(source, { generate: "client", fragments: "tree" })`. Setting `fragments: "tree"` is a clever choice: it tells Svelte 5 to emit `$.from_tree([...])` element-creation arrays instead of `$.from_html("<div>...</div>")` HTML-string parsing (`innerHTML` + `<template>` cloning). Its Bun plugin also detects entry-point files (`!args.importer`) and auto-injects `installDOMShims()` + `if (import.meta.main) __opentui_render(Component)` so `bun --conditions=browser counter.svelte` runs a bare `.svelte` file with zero bootstrap boilerplate. The trade-offs: Svelte 5's `package.json` forces every invocation to pass `--conditions=browser` (otherwise Svelte resolves its SSR server bundle), and there is no Node.js support.
   - **`@opentui/ember` (`scripts/ember-transform.ts`, `ember-plugin.ts`, `node-loader.ts`):** Requires a heavier Babel stack (`content-tag` + `babel-plugin-ember-template-compilation` + legacy decorators + `renamed-modules` virtual specifier rewriting), **but** needs no `--conditions=browser` flag, runs raw `.gjs`/`.gts` natively in both Bun and Node 26+ (`--import @opentui/ember/node-loader`), and ships prebuilt zero-loader `dist/index.js`.

6. **Shared Public-API-Only Discipline:**
   - Like `opentui-svelte`, `@opentui/ember` avoids coupling to private framework runtime internals: features that Glimmer has no public API for (render/revalidation error boundaries, plugin crash isolation slots, and arbitrary arg-bag currying) are intentionally omitted rather than emulated with prototype monkey-patches. Meanwhile, everything Ember natively supports via public APIs—22 Glint-typed primitives, `<Portal>` via `{{#in-element}}`, built-in `{{component}}`, `{{on}}`/`{{ref}}`/`{{onKey}}`/`{{onResize}}`, scoped per-root `OpenTUIDocument`, destroyable hooks, scrollback snapshots, and Bun/Node 26 loaders—works cleanly without touching private internals.

### 4.3 Core Architectural Trade-Offs

- **Solid** sits closest to the metal: its universal renderer compiles JSX directly to `createElement`/`setProperty`/`insertNode` calls on `BaseRenderable` instances with zero wrapper nodes and synchronous fine-grained updates.
- **React** adds a Fiber VDOM tree on top of `Renderable`s, trading extra JS allocations and diffing for standard JSX tooling (no custom Babel plugin) and React 19's native `ErrorBoundary` + `createPortal`.
- **`opentui-svelte`** demonstrates the **minimalist DOM-only ceiling**: ~571 lines and zero internal coupling to Svelte 5, enough for basic reactive layouts, but constrained by global singletons, HTML tag aliasing (`<div>` -> `BoxRenderable`), invisible-box comment/fragment nodes, lost type safety, and unmapped events/destruction.
- **Ember** demonstrates a **production-grade hybrid DOM-facade architecture on 100% public APIs**: Glimmer's compiled bytecode VM avoids full-tree VDOM diffing via autotracking, and by pairing a lightweight per-root DOM facade (facade-only comments/fragments + deferred microtask destruction + dual event bridge) with capitalized Glint-typed wrapper components (`{{applyProps this.args}}`), `@opentui/ember` overcomes nearly all of `opentui-svelte`'s DOM limitations while running real `ember-source` 7 with zero private-internal monkey-patching. The remaining trade-offs are:
  1. Per-primitive wrapper overhead (Glimmer component instance + `(element ...)` + `{{applyProps}}` + `OpenTUIElement` around each `Renderable`), and
  2. Default 16ms `requestAnimationFrame` shim latency unless flushed inside `run()`.

---

## 5. Actionable Insights, Technical Risks, Parity Gaps & Open Questions

### 5.1 Concrete Edge Cases, Bugs & Technical Risks in Source

1. **No public API to register custom services on the root `OpenTUIOwner` before mount (`packages/ember/src/runtime/mount.ts:19-26, 106-110`):**
   - `RenderOptions` only accepts `{ args?: Record<string, unknown> }`, and `EmberRoot` only exposes `{ render, unmount }`. `createRoot` constructs `new OpenTUIOwner(...)` internally and never exposes it or accepts `owner` / `configureOwner` / `services`.
   - **Impact:** Although `OpenTUIOwner` implements full `@ember/owner` DI and `@service("opentui-renderer")` works, application developers **cannot** register their own `@service` singletons before the root component constructs—short-circuiting one of Ember's signature architectural strengths.

2. **Reactive flush cadence is decoupled from `CliRenderer`'s frame loop (`packages/ember/src/dom/shims.ts`):**
   - `installDOMShims` polyfills `globalThis.requestAnimationFrame` with `setTimeout(..., 16)` (~62.5 Hz). Ordinary `@tracked` mutations (e.g., typing into an `<Input>` or clicking a `<Box>`) sit in Backburner until that 16ms timer fires, _then_ mutate `Renderable`s and trigger `CliRenderer.requestRender()`, which schedules its own frame—potentially adding an extra frame of input latency or running out of phase with `targetFps` (e.g., 30fps or 120fps) and `ManualClock` in tests.
   - By contrast, `onAnimationTick` (`packages/ember/src/hooks/lifecycle.ts`) wraps callbacks in public `run(() => callback(...))` so animation updates commit synchronously on the tick's own frame, and exposes an `AnimationTickHandle` (`{ setFps, stop }`) to update or pause rates without private `_backburner` hooks.

3. **Dual prop cache on `OpenTUIElement` and `@style` event-prop bypass (`packages/ember/src/dom/element.ts:216-217`, `packages/ember/src/utils/props.ts:103-148`):**
   - `OpenTUIElement` tracks `_propCache` (from `setAttribute`/`setProp`) separately from `_argsCache` (from `applyProps`). Passing the same property via both `@arg` and splattribute on a capitalized component (e.g., `<Box @padding={{2}} padding="1">`) can cause cache desync when one side updates or resets to `undefined`.
   - In untyped `.gjs`, passing `@style={{hash onMouseDown=this.fn}}` bypasses `isBlockedEventProp` because `setRenderableProp` (`packages/core/src/renderables/props.ts:25-32`) writes keys inside `style` directly to `target[key]`, which would overwrite `OpenTUIElement._bridgedProperties`'s multiplexer dispatcher on `renderable.onMouseDown`.

4. **Workspace plain `.ts`/`.js` decorator heuristic (`packages/ember/scripts/ember-plugin.ts:72-84`, `node-loader.ts:91-97`):**
   - Plain `.ts`/`.js` files (not `.gts`/`.gjs`) are only sent through Babel if they match `/@(?:ember|glimmer)\//`, `/(?:^|[\s;{])@(?:tracked|cached|service|action)\b/m`, or `@ember/template-compil`. A helper class in a plain `.ts` file using a custom legacy decorator (e.g., `@localCopy`, `@debounce`) without importing `@ember/*` or `@glimmer/*` will bypass Babel and hit raw Bun/Node execution.

5. **Example & peerDependency discrepancies:**
   - `packages/ember/examples/click-box.gts:11-13` defines an unused `quit()` function.
   - `packages/ember/examples/getting-started.gts:11, 26` uses Ember 7's standalone `tracked(0)` cell and auto-imported `fn` without importing `fn`—valid in Ember 7.4+, and `create-renderable-component.ts` relies on Ember 7.1's built-in `(element)` helper, whereas `package.json:85` currently declares `peerDependencies: "ember-source": ">=6.8.0"`.

### 5.2 Monorepo & Feature Parity Gaps

- **Missing Ember entrypoints in companion packages:**
  - `packages/qrcode/package.json` exports `./react` and `./solid`, not `./ember`.
  - `packages/ssh/package.json` includes React and Solid example apps/typechecks, not Ember.
  - `scripts/link-opentui-dev.sh` accepts `--react` and `--solid`, not `--ember`.
  - Root `README.md` and `packages/web` documentation site & API history (`api/*.txt`) do not yet include `@opentui/ember`.
- **Core renderables not yet wrapped as default components:** `TextTableRenderable`, `EmbeddedTerminalRenderable`, `ScrollBarRenderable`, and `FrameBufferRenderable` require a manual `createRenderableComponent()` call, even though `@opentui/ember` already ships built-in event maps/bindings for `ScrollBar` and `EmbeddedTerminal` (`src/hooks/modifiers.ts:370-382`, `src/dom/element.ts:81-85`) and `content` handling for `TextTableRenderable` (`src/utils/props.ts:137`).
- **No reconciler benchmark yet:** Unlike `packages/solid/scripts/reconciler-benchmark.ts`, `packages/ember` has no benchmark measuring the cost of `createRenderableComponent` + `{{applyProps}}` + `OpenTUIElement` vs Solid/React on large lists or high-FPS updates.

### 5.3 Open Design Questions for Ember Maintainers

1. **Application DI & Services Ergonomics:** Should `createRoot(renderer, options)` and `render(App, rendererOrConfig, options)` accept `owner` / `configureOwner(owner)` / `services: Record<string, ServiceClass>` so Ember developers can use `@service` idiomatically across their TUI app? Should `RendererService` be typed on `@ember/service`'s `Registry` interface via module augmentation?
2. **Hooks (`useKeyboard(this, ...)`) vs Ember Resources / Modifiers:** Passing `this` into React-style `use*(this, ...)` hooks in `constructor` works cleanly with `@ember/destroyable`, but feels slightly non-idiomatic to Ember devs used to Services, Modifiers, or Resources (and doesn't work inside template-only `<template>` components!). Should more hooks get template-modifier equivalents (like `{{onKey}}` and `{{onResize}}`), or should `RendererService` expose composable primitives?
3. **Focus-Scoped vs Global `{{onKey}}`:** Currently `{{onKey "escape" this.close}}` attaches to `renderer.keyInput` globally regardless of which element holds focus (`src/hooks/modifiers.ts`), whereas `{{on "keydown" this.handleKey}}` fires only on the focused renderable. Is that distinction obvious enough in docs and naming (e.g., `{{onGlobalKey}}` vs `{{onKey}}`), or should `{{onKey}}` support `scope="element" | "renderer"` like `{{onResize}}`?
4. **Synchronizing Glimmer Revalidation with `CliRenderer`'s Frame Clock:** Instead of shimming `requestAnimationFrame` with `setTimeout(..., 16)`, could `shims.ts` / `mount.ts` hook Glimmer's revalidation into `CliRenderer`'s clock / frame loop (or microtask flush before native paint) to eliminate the extra 0-16ms latency hop and integrate cleanly with `ManualClock` in tests?
5. **Upstream Public Error Boundary Support:** `<ErrorBoundary>` and plugin crash-isolation slots (`<Slot>` / `<TreeSlot>`) were intentionally removed so `@opentui/ember` stays 100% on public Ember/Glimmer APIs. If error-boundary or plugin-slot isolation is desired later, should the Ember community pursue an official upstream RFC for render/revalidation error hooks in `@ember/renderer`?
6. **Peer Dependency Contract (`ember-source >=6.8.0` vs `^7.1.0`/`^7.4.2`):** Because `create-renderable-component.ts` uses Ember 7.1's public `(element)` helper and `examples/getting-started.gts` uses Ember 7.3's `tracked(0)`, aligning and CI-testing the true minimum `ember-source` peer dependency will avoid surprise breakage for consumers.
7. **Eliminating Wrapper Overhead on Hot Primitives:** Because every `<Box>` currently instantiates a Glimmer component + `{{#let (element this.elementTagName)}}` + `{{applyProps}}`, benchmarking large lists (e.g., 1,000-row virtualized logs/tables) will reveal whether a dedicated Glimmer custom component manager or template-only fast path is worthwhile.
8. **Build & Bundler Story Beyond Bun/Node Loaders:** For teams already using Vite/Rollup or publishing precompiled CLI binaries (`bun build --compile` or npm-distributed Node CLIs), should `@opentui/ember` document/ship a thin Vite/esbuild/Rolldown plugin wrapper around `transformEmberSource`, or standardize on `Bun.build({ plugins: [emberPlugin] })`?
