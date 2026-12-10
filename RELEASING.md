# Releasing `opentui-ember`

This document describes the step-by-step workflow for publishing a new version of `opentui-ember` to npm.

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
- Logged into npm with publish access to `opentui-ember` (`npm whoami` to verify, `npm login` if needed).

## Step-by-Step Release Checklist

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
- If 2FA is enabled on your npm account, complete the OTP/auth prompt when asked.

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
gh release create vX.Y.Z --generate-notes
```

## Tips & Common Gotchas

- **Spotted a mistake right after publishing?** Do not try to unpublish or overwrite the release. Fix the issue, commit it, and publish the next patch version.
- **README updates on npm:** npm displays the `README.md` bundled inside the most recently published tarball. Updating `README.md` on GitHub will not update the npm package page until the next publish.
- **Publishing a pre-release (optional):** To test a release on npm without making it the default `latest` install:

  ```bash
  npm version prerelease --preid=beta   # e.g. 0.2.0-beta.0
  npm publish --tag beta
  git push --follow-tags
  ```
