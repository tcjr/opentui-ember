import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { requireNode26 } from "../../../scripts/node26.mjs"
import { createEmberTransformPlugin } from "./ember-plugin.js"

const scriptDir = dirname(fileURLToPath(import.meta.url))
const packageRoot = resolve(scriptDir, "..")
const workspaceRoot = resolve(packageRoot, "..", "..")
const corePackageRoot = resolve(packageRoot, "..", "core")
const coreDistRoot = resolve(corePackageRoot, "dist")
const outDir = resolve(packageRoot, ".node-test")
const localDir = resolve(packageRoot, ".node-test-local")
const nodeTestTimeoutMs = 30_000
const nodeProcessTimeoutMs = 5 * 60_000
const nodePath = requireNode26()

// Tests that specifically exercise Bun-only plugin APIs, raw Bun spawn flags, workspace ember-tsc CLI,
// or Bun test-discovery wrapper for .gjs/.gts suites.
const nodeExcludedTests = new Set([
  "ember-plugin.test.ts",
  "ember-transform.test.ts",
  "gjs-gts-suites.test.ts",
  "typecheck.test.ts",
])

function collectNodeTestEntries(): { source: string; output: string }[] {
  const testsDir = join(packageRoot, "tests")
  const discovered = readdirSync(testsDir)
    .filter((file) => /\.test\.(?:ts|gjs|gts)$/.test(file) && !nodeExcludedTests.has(file))
    .filter((file) => !file.startsWith("runtime-plugin-support"))
    .sort()

  return discovered.map((file) => ({
    source: `tests/${file}`,
    output: `tests/${file.replace(/\.[^.]+$/, ".js")}`,
  }))
}

const testEntries = collectNodeTestEntries()
const emittedAllowlist = testEntries.map((entry) => `.node-test/${entry.output}`)

let exitCode = 0

try {
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })

  ensureCoreBuildArtifacts()
  writeCoreDistProxyPackage()

  for (const entry of testEntries) {
    await buildEntryPoint(entry.source, entry.output)
  }
  await buildEntryPoint("../core/src/testing/bun-test-node.ts", "src/testing/bun-test-node.js")

  mkdirSync(localDir, { recursive: true })
  exitCode = run(
    nodePath,
    [
      "--disable-warning=SecurityWarning",
      "--disable-warning=ExperimentalWarning",
      "--permission",
      `--allow-fs-read=${workspaceRoot}`,
      ...(process.env.OTUI_ASSET_ROOT ? [`--allow-fs-read=${resolve(process.env.OTUI_ASSET_ROOT)}`] : []),
      `--allow-fs-write=${outDir}`,
      `--allow-fs-write=${localDir}`,
      "--allow-child-process",
      "--allow-worker",
      "--allow-ffi",
      "--experimental-ffi",
      "--import",
      "./scripts/test-node-hook.mjs",
      "--test-concurrency=1",
      `--test-timeout=${nodeTestTimeoutMs}`,
      "--test",
      ...emittedAllowlist,
    ],
    {
      cwd: packageRoot,
      timeout: nodeProcessTimeoutMs,
      env: { ...process.env, XDG_DATA_HOME: localDir },
    },
  )
} finally {
  rmSync(outDir, { recursive: true, force: true })
  rmSync(localDir, { recursive: true, force: true })
}

process.exit(exitCode)

async function buildEntryPoint(source: string, output: string): Promise<void> {
  const result = await Bun.build({
    entrypoints: [join(packageRoot, source)],
    outdir: outDir,
    naming: output,
    target: "node",
    format: "esm",
    sourcemap: "external",
    external: ["bun:test", "@opentui/core", "@opentui/core/testing", "ember-source", "ember-source/*"],
    plugins: [createEmberTransformPlugin()],
  })

  if (!result.success) {
    console.error(`Failed to build ${source}`)
    for (const log of result.logs) {
      console.error(log)
    }
    process.exit(1)
  }
}

function ensureCoreBuildArtifacts(): void {
  const nativePackageName = `@opentui/core-${process.platform}-${process.arch}`
  const nativePackageDir = join(corePackageRoot, "node_modules", nativePackageName)
  const hasCoreDist = existsSync(join(coreDistRoot, "index.node.js")) && existsSync(join(coreDistRoot, "testing.js"))

  if (hasCoreDist && existsSync(nativePackageDir)) {
    return
  }

  const buildExitCode = run("bun", ["run", "build"], { cwd: corePackageRoot })
  if (buildExitCode !== 0) {
    process.exit(buildExitCode)
  }
}

function writeCoreDistProxyPackage(): void {
  const proxyDir = join(outDir, "node_modules", "@opentui", "core")
  mkdirSync(proxyDir, { recursive: true })

  const relativeCoreDistIndex = relative(proxyDir, join(coreDistRoot, "index.node.js")).replaceAll("\\", "/")
  const relativeCoreDistTesting = relative(proxyDir, join(coreDistRoot, "testing.js")).replaceAll("\\", "/")

  writeFileSync(join(proxyDir, "index.js"), `export * from ${JSON.stringify(relativeCoreDistIndex)}\n`)
  writeFileSync(join(proxyDir, "testing.js"), `export * from ${JSON.stringify(relativeCoreDistTesting)}\n`)

  writeFileSync(
    join(proxyDir, "package.json"),
    JSON.stringify(
      {
        name: "@opentui/core",
        private: true,
        type: "module",
        exports: {
          ".": "./index.js",
          "./testing": "./testing.js",
        },
      },
      null,
      2,
    ),
  )
}

function run(
  command: string,
  args: string[],
  options: { cwd?: string; timeout?: number; env?: NodeJS.ProcessEnv } = {},
): number {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? packageRoot,
    env: options.env ?? process.env,
    stdio: "inherit",
    timeout: options.timeout,
  })

  if (result.error) {
    if (result.error.name === "TimeoutError") {
      console.error(`Command timed out after ${options.timeout}ms: ${command} ${args.join(" ")}`)
    }

    throw result.error
  }

  return result.status ?? 1
}
