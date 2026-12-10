# create-opentui-ember

Scaffold a new [OpenTUI](https://github.com/anomalyco/opentui) + Ember (`.gts`) terminal app configured for **Node.js 26.4+** and **pnpm**.

## Quick Start

```bash
pnpm create opentui-ember my-app
cd my-app
pnpm start
```

## Options

```text
Usage: create-opentui-ember [project-directory] [options]

Options:
  --no-install   Skip running pnpm install
  --no-git       Skip initializing a git repository
  -f, --force    Overwrite target directory if it is not empty
  -v, --version  Show version number
  -h, --help     Show this help message
```

## What's Included

The generated app stays minimal while giving you the core workflow out of the box:

- **Runtime**: Node.js `>=26.4.0` with `opentui-ember/node-loader` (`pnpm start`) — no Bun required
- **Testing**: Built-in `node:test` with `testRender` from `opentui-ember/test-utils` (`pnpm test`)
- **Typechecking**: Glint template-aware TypeScript checking via `ember-tsc` (`pnpm typecheck`)
- **Formatting**: Prettier with `prettier-plugin-ember-template-tag` (`pnpm format`, `pnpm format:check`)
