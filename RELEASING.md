# Releasing `opentui-ember` and `create-opentui-ember`

This repository publishes two independent npm packages:

- `opentui-ember` — root package (`package.json`)
- `create-opentui-ember` — CLI scaffolder (`packages/create-opentui-ember/package.json`), invoked via `pnpm create opentui-ember`

This document describes the step-by-step workflow for publishing both packages to npm.

## When to Bump the Version

**Wait until you are ready to publish.**

- During normal development (features, bug fixes, doc updates, PRs), leave `"version"` in `package.json` at the last published version.
- Right before publishing, bump `"version"` **once** in its own dedicated release commit with a matching git tag (for example, `v0.1.1`).

Why:

- Multiple commits and PRs can go into a single release without burning version numbers.
- You do not have to guess in advance whether the next release will be a patch or minor bump.
- npm never allows overwriting an already-published version—every `npm publish` must have a strictly new version number.

## Choosing the Next Version (SemVer)

Versions follow `MAJOR.MINOR.PATCH`.

While the package is on `0.x.y` (pre-1.0):

| Change type                                                | Bump      | Example            |
| ---------------------------------------------------------- | --------- | ------------------ |
| Bug fixes, internal refactors, README/doc updates          | **patch** | `0.1.0` -> `0.1.1` |
| New features, new components/hooks, or 0.x breaking change | **minor** | `0.1.0` -> `0.2.0` |
| First stable public API release                            | **major** | `0.x.y` -> `1.0.0` |

Once the package reaches `1.0.0`, breaking changes bump **major**, backwards-compatible features bump **minor**, and bug fixes bump **patch**.

## Prerequisites

- **Bun >= 1.3.14** (pinned at `1.4.1`) and **Node.js >= 26.4.0** (pinned in `.node-version`).
- Logged into npm with publish access to `opentui-ember` and `create-opentui-ember` (`npm whoami` to verify, `npm login` if needed).

## Releasing `opentui-ember`

### 1. Make, verify, and commit your changes (without bumping the version)

Run the same verification suite executed in `.github/workflows/ci.yml`:

```bash
bun run fmt:check
bun run lint:ci
bun run build --ci
bun run typecheck
bun run test
bun run test:js:node
bun run test:dist --skip-build
bun run test:create
bun run test:create:e2e --skip-build   # needs pnpm and python3
```

Commit your changes and push them to `main`, and make sure GitHub CI is green.

### 2. Start from a clean, up-to-date `main`

```bash
git checkout main
git pull
git status       # should report a clean working tree
npm whoami       # confirm you are logged into npm
```

### 3. Bump the version and tag the commit

Use `npm version` instead of editing `package.json` manually:

```bash
npm version patch   # e.g. 0.1.0 -> 0.1.1
# or
npm version minor   # e.g. 0.1.0 -> 0.2.0
```

This automatically:

1. Updates `"version"` in `package.json`.
2. Creates a release commit (e.g., `0.1.1`).
3. Creates a matching git tag (e.g., `v0.1.1`).

### 4. Inspect the package tarball (dry run)

```bash
bun run pack:check
```

`package.json` defines `"prepack": "bun run build --ci"`, so this runs a fresh CI build via `scripts/build.ts` and prints every file that will be packed (governed by `"files": ["dist", "README.md", "LICENSE"]` plus `package.json`). Skim the output to make sure the expected files are present and nothing unintended snuck in.

### 5. Publish to npm

```bash
npm publish
```

- npm automatically runs `prepack` (`bun run build --ci`) before uploading.
- `"publishConfig": { "access": "public" }` is already set in `package.json`.
- If 2FA is enabled on your npm account, complete the OTP/auth prompt when asked. See [Two-factor authentication](#two-factor-authentication-2fa) below.

### 6. Push the release commit and tag to GitHub

Once `npm publish` succeeds, push both the version commit and the tag:

```bash
git push --follow-tags
```

_(Publishing before pushing the tag avoids having to move or delete a remote tag if `npm publish` fails.)_

### 7. Verify on npm and (optionally) create a GitHub Release

Verify the new version is live on npm:

```bash
npm view opentui-ember version
```

Optionally create a GitHub Release with auto-generated notes (replace `vX.Y.Z` with your new tag):

```bash
gh release create vX.Y.Z --generate-notes --notes-start-tag vPREVIOUS
```

`--notes-start-tag` keeps GitHub from starting the notes at a more recent `create-opentui-ember@…` tag.

### 8. Update the `create-opentui-ember` template (if needed)

New apps get whatever version matches the `"opentui-ember"` range in `packages/create-opentui-ember/template/package.json`. Do this step **after** `npm publish` succeeds, never before: the template must not point at an unpublished version. The `prepublishOnly` check in `create-opentui-ember` enforces this.

| What you just released                                                    | Template change                            | Release `create-opentui-ember`? |
| ------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------- |
| Patch (`0.3.0` -> `0.3.1`)                                                | None: `^0.3.0` already covers `0.3.1`      | No                              |
| Patch that the template code depends on (for example, a bug fix it needs) | Raise the floor: `^0.3.0` -> `^0.3.1`      | Yes                             |
| `0.x` minor (`0.3.x` -> `0.4.0`) or `1.0+` major                          | Move to the new line: `^0.3.0` -> `^0.4.0` | Yes                             |

When you update it, also bring the template's other shared dependencies (`@opentui/core`, `ember-source`, `@glimmer/component`, `@glint/*`) up to the ranges in the root `package.json`. Then run `bun run test:create:e2e` and follow [Releasing `create-opentui-ember`](#releasing-create-opentui-ember).

## Releasing `create-opentui-ember`

`pnpm create opentui-ember` (as well as `npm create` / `yarn create`) resolves the separate `create-opentui-ember` package from npm. Publishing from the repository root only publishes `opentui-ember`; `create-opentui-ember` must be published from `packages/create-opentui-ember`.

### 1. Verify the template and run checks

From the repository root, confirm that `"opentui-ember"` in `packages/create-opentui-ember/template/package.json` targets the current published version of `opentui-ember` (see [step 8 above](#8-update-the-create-opentui-ember-template-if-needed)), then run formatting, linting, and tests:

```bash
bun run fmt:check
bun run lint:ci
bun run test:create
bun run test:create:e2e   # scaffolds a real app and runs install/test/typecheck/format:check/start
(cd packages/create-opentui-ember && npm run check:template-deps)
```

`test:create:e2e` runs the generated app against the local `opentui-ember` build. `check:template-deps` checks the npm registry: it fails if any range in the template's `package.json` matches no published version. It also runs automatically as `prepublishOnly`, so `npm publish` refuses to ship a template that new users could not install. **Always publish `opentui-ember` first**, then `create-opentui-ember`.

You can also test the CLI locally from any outside directory before publishing:

```bash
node /path/to/opentui-ember/packages/create-opentui-ember/bin/create-opentui-ember.js my-tui-app
```

Commit and push any template or CLI changes to `main` first.

### 2. Start from a clean, up-to-date `main`

```bash
git checkout main
git pull
git status       # should report a clean working tree
npm whoami       # confirm you are logged into npm
```

### 3. Bump the version (subsequent releases only)

- **First publish (`0.1.0`):** Skip bumping—`packages/create-opentui-ember/package.json` is already at `0.1.0`.
- **Subsequent releases:** Bump `"version"` in `packages/create-opentui-ember/package.json` without creating a root-style `vX.Y.Z` tag, then commit and tag with a package-prefixed tag so tags do not collide with `opentui-ember`:

  ```bash
  cd packages/create-opentui-ember
  npm version patch --no-git-tag-version   # or minor
  cd ../..
  git add packages/create-opentui-ember/package.json
  git commit -m "create-opentui-ember@X.Y.Z"
  git tag -a create-opentui-ember@X.Y.Z -m "create-opentui-ember@X.Y.Z"
  ```

  Use an annotated tag (`-a`): `git push --follow-tags` only pushes annotated tags, so a lightweight tag would silently stay local.

### 4. Inspect the package tarball (dry run)

```bash
cd packages/create-opentui-ember
npm run pack:check
```

Confirm the tarball contains `bin/`, `src/`, `template/`, `README.md`, `LICENSE`, and `package.json` (and nothing unintended).

### 5. Publish to npm

```bash
npm publish
```

`"publishConfig": { "access": "public" }` is already set in `packages/create-opentui-ember/package.json`. Complete the 2FA/OTP prompt if enabled (see [Two-factor authentication](#two-factor-authentication-2fa)).

### 6. Push commit and tag (if created)

For the first publish (if you want a tag for `0.1.0`), tag `HEAD` with `git tag -a create-opentui-ember@0.1.0 -m "create-opentui-ember@0.1.0"`. Then push:

```bash
git push --follow-tags
```

Confirm the tag reached GitHub with `git ls-remote --tags origin`. If it is missing (for example, it was created as a lightweight tag), push it by name: `git push origin create-opentui-ember@X.Y.Z`.

Optionally create a GitHub Release. Pass `--notes-start-tag` so the notes start from the previous `create-opentui-ember` tag rather than the most recent `vX.Y.Z` tag, and `--latest=false` so the `opentui-ember` release stays marked as latest:

```bash
gh release create create-opentui-ember@X.Y.Z --generate-notes \
  --notes-start-tag create-opentui-ember@PREVIOUS --latest=false
```

### 7. Verify on npm

```bash
npm view create-opentui-ember version
```

And smoke-test from a temporary directory outside this repo:

```bash
pnpm create opentui-ember my-tui-app
```

## Two-factor authentication (2FA)

With 2FA enabled, `npm publish` asks you to approve the publish in the browser (or enter an OTP):

- **Run `npm publish` in a real, interactive terminal.** Without a TTY (for example, a command run by a tool or an editor integration), npm cannot wait for browser approval: it prints an auth URL and exits with `EOTP`. Approving that URL afterwards does not publish anything.
- With an authenticator app, you can skip the browser flow: `npm publish --otp=123456`.
- After you approve, the new version can take a minute or so to show up in `npm view` and longer on the npmjs.com package page (which is cached). Check the registry directly with `npm view <package> dist-tags --prefer-online`.
- If a retry fails with `409 Conflict ... Cannot publish over previously staged version`, an earlier attempt is still being processed. Wait a minute and check `npm view <package> versions --prefer-online` before trying again or bumping the version.

## Tips & Common Gotchas

- **Spotted a mistake right after publishing?** Do not try to unpublish or overwrite the release. Fix the issue, commit it, and publish the next patch version.
- **README updates on npm:** npm displays the `README.md` bundled inside the most recently published tarball. Updating `README.md` on GitHub will not update the npm package page until the next publish.
- **Publishing a pre-release (optional):** To test a release on npm without making it the default `latest` install:

  ```bash
  npm version prerelease --preid=beta   # e.g. 0.2.0-beta.0
  npm publish --tag beta
  git push --follow-tags
  ```
