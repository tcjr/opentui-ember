#!/usr/bin/env node
/**
 * Pre-publish guard: every dependency range in template/package.json must be
 * satisfiable from the npm registry. Otherwise `pnpm create opentui-ember`
 * would publish a scaffolder whose first `pnpm install` fails, e.g. when the
 * template asks for an `opentui-ember` version that has not been published yet.
 *
 * Runs automatically via `prepublishOnly`; run manually with
 * `npm run check:template-deps`.
 */

import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const TEMPLATE_PACKAGE_JSON = fileURLToPath(new URL("../template/package.json", import.meta.url))

/** Returns the published versions of `name` that satisfy `range` (empty if none). */
export function viewMatchingVersions(name, range, { spawnSyncImpl = spawnSync } = {}) {
  const result = spawnSyncImpl("npm", ["view", `${name}@${range}`, "version", "--json"], {
    encoding: "utf8",
    shell: process.platform === "win32",
  })

  if (result.error) {
    throw new Error(`Could not run npm view for ${name}@${range}: ${result.error.message}`)
  }

  const stdout = (result.stdout ?? "").trim()
  if (result.status !== 0) {
    // npm exits non-zero with E404 / ETARGET when nothing matches.
    if (/E404|ETARGET|No match found/i.test(`${stdout}\n${result.stderr ?? ""}`)) {
      return []
    }
    throw new Error(`npm view ${name}@${range} failed:\n${result.stderr ?? ""}`)
  }

  if (stdout === "") {
    return []
  }

  const parsed = JSON.parse(stdout)
  return Array.isArray(parsed) ? parsed : [parsed]
}

/** Returns a list of problems; an empty list means every range resolves. */
export function checkTemplateDependencies(pkg, { viewImpl = viewMatchingVersions } = {}) {
  const problems = []
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }

  for (const [name, range] of Object.entries(deps)) {
    const versions = viewImpl(name, range)
    if (versions.length === 0) {
      problems.push(`${name}@${range} matches no published version`)
    }
  }

  return problems
}

function main() {
  const pkg = JSON.parse(readFileSync(TEMPLATE_PACKAGE_JSON, "utf8"))
  const problems = checkTemplateDependencies(pkg)

  if (problems.length > 0) {
    console.error("template/package.json has dependencies that new apps cannot install:\n")
    for (const problem of problems) {
      console.error(`  - ${problem}`)
    }
    console.error(
      "\nPublish the missing versions first (for opentui-ember, release it before create-opentui-ember; see RELEASING.md), or fix the ranges.",
    )
    process.exitCode = 1
    return
  }

  console.log("All template dependency ranges resolve on the npm registry.")
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
}
