/**
 * Smoke-tests the packed npm consumer contract for `@opentui/ember`.
 *
 * This verifies the built tarballs install in a fresh project, the published
 * `exports` map resolves correctly in Node and Bun, a consumer `.gts` file
 * typechecks with `ember-tsc --noEmit`, `dist/index.js` runs in plain Node
 * with zero loader, `node --import @opentui/ember/node-loader` runs raw
 * `.gjs`/`.gts` files directly, Bun `--preload @opentui/ember/preload` runs
 * raw `.gjs`/`.gts` files, and Bun-only subpaths fail with the intended error
 * instead of ESM export errors.
 */

import { spawnSync, type SpawnSyncReturns } from "node:child_process"
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, relative, resolve } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

import { requireNode26 } from "../../../scripts/node26.mjs"
import { transformEmberSource } from "./ember-transform.js"

interface PackageJson {
  name: string
  version: string
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const rootDir = resolve(__dirname, "..")
const workspaceRoot = resolve(rootDir, "..", "..")
const coreRootDir = resolve(rootDir, "..", "core")
const distDir = join(rootDir, "dist")
const coreDistDir = join(coreRootDir, "dist")
const args = new Set(process.argv.slice(2))
const keepTemp = args.has("--keep-temp")
const skipBuild = args.has("--skip-build")
const offlineOnly = args.has("--offline")
const nodePath = requireNode26()

const packageJson = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf8")) as PackageJson
const corePackageJson = JSON.parse(readFileSync(join(coreRootDir, "package.json"), "utf8")) as PackageJson
const nativePackageName = `${corePackageJson.name}-${process.platform}-${process.arch}`
const nativePackageDir = join(coreRootDir, "node_modules", nativePackageName)
const emberSourceVersion = packageJson.devDependencies?.["ember-source"] ?? ">=6.8.0"
const glimmerComponentVersion = packageJson.dependencies?.["@glimmer/component"] ?? "^2.2.1"
const emberTscVersion = packageJson.devDependencies?.["@glint/ember-tsc"] ?? "^1.14.4"
const glintTemplateVersion = packageJson.devDependencies?.["@glint/template"] ?? "^1.11.1"
const commandTimeoutMs = 5 * 60 * 1000

function runCommand(
  command: string,
  commandArgs: string[],
  cwd: string,
  errorMessage: string,
  options: { stdio?: "inherit" | "pipe"; env?: NodeJS.ProcessEnv } = {},
): SpawnSyncReturns<Buffer> {
  const result = spawnSync(command, commandArgs, {
    cwd,
    env: options.env ?? process.env,
    stdio: options.stdio ?? "inherit",
    timeout: commandTimeoutMs,
  })

  if (result.error) {
    throw new Error(`${errorMessage}: ${result.error.message}`)
  }

  if (result.status !== 0) {
    const detail = options.stdio === "pipe" ? `\n${result.stderr?.toString("utf8") ?? ""}` : ""
    throw new Error(`${errorMessage}${detail}`)
  }

  return result
}

function runCommandExpectFailure(
  command: string,
  commandArgs: string[],
  cwd: string,
  errorMessage: string,
): SpawnSyncReturns<Buffer> {
  const result = spawnSync(command, commandArgs, {
    cwd,
    stdio: "pipe",
    timeout: commandTimeoutMs,
  })

  if (result.error) {
    throw new Error(`${errorMessage}: ${result.error.message}`)
  }

  if (result.status === 0) {
    throw new Error(errorMessage)
  }

  return result
}

function ensureBuildArtifacts(): void {
  if (!skipBuild) {
    runCommand("bun", ["run", "build"], coreRootDir, "Core build failed")
    runCommand("bun", ["run", "build"], rootDir, "Ember build failed")
  }

  if (!existsSync(coreDistDir)) {
    throw new Error(`Missing core dist directory at ${coreDistDir}. Run bun run build in packages/core first.`)
  }

  if (!existsSync(distDir)) {
    throw new Error(`Missing ember dist directory at ${distDir}. Run bun run build first.`)
  }

  if (!existsSync(nativePackageDir)) {
    throw new Error(
      `Missing native package directory at ${nativePackageDir}. Run bun run build in packages/core first.`,
    )
  }
}

function packArtifact(packageDir: string, packDir: string, npmEnv: NodeJS.ProcessEnv): string {
  const result = runCommand(
    "npm",
    ["pack", "--pack-destination", packDir],
    packageDir,
    `Failed to pack ${packageDir}`,
    {
      stdio: "pipe",
      env: npmEnv,
    },
  )

  const tarballName = result.stdout.toString("utf8").trim().split(/\r?\n/).at(-1)
  if (!tarballName) {
    throw new Error(`Failed to determine tarball name for ${packageDir}`)
  }

  return join(packDir, tarballName)
}

function writeConsumerPackage(
  consumerDir: string,
  emberTarball: string,
  coreTarball: string,
  nativeTarball: string,
): void {
  const emberDependency = `file:${relative(consumerDir, emberTarball).replaceAll("\\", "/")}`
  const coreDependency = `file:${relative(consumerDir, coreTarball).replaceAll("\\", "/")}`
  const nativeDependency = `file:${relative(consumerDir, nativeTarball).replaceAll("\\", "/")}`

  writeFileSync(
    join(consumerDir, "package.json"),
    JSON.stringify(
      {
        name: "opentui-ember-dist-test-node",
        private: true,
        type: "module",
        dependencies: {
          [packageJson.name]: emberDependency,
          [corePackageJson.name]: coreDependency,
          [nativePackageName]: nativeDependency,
          "ember-source": emberSourceVersion,
          "@glimmer/component": glimmerComponentVersion,
          "@glint/ember-tsc": emberTscVersion,
          "@glint/template": glintTemplateVersion,
          "@types/node": "^24.0.0",
          typescript: "^5",
        },
      },
      null,
      2,
    ),
  )
}

function writeTypecheckFixture(consumerDir: string): void {
  writeFileSync(
    join(consumerDir, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ESNext",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          types: ["ember-source/types", "node"],
          experimentalDecorators: true,
          noEmit: true,
          skipLibCheck: true,
          strict: true,
          verbatimModuleSyntax: true,
        },
        glint: {
          environment: ["ember-template-imports"],
        },
        include: ["fixture.gts"],
      },
      null,
      2,
    ),
  )

  writeFileSync(
    join(consumerDir, "fixture.gts"),
    `import Component from "@glimmer/component"
import type { TOC } from "@ember/component/template-only"
import { tracked } from "@glimmer/tracking"
import { hash } from "@ember/helper"
import type { BoxRenderable, TextRenderable } from "@opentui/core"
import {
  Box,
  Dynamic,
  ErrorBoundary,
  Portal,
  Text,
  ref,
  testRender,
  useKeyboard,
  useRenderer,
} from ${JSON.stringify(packageJson.name)}

const Fallback: TOC<{ Args: { error: Error; reset: () => void } }> = <template>
  <Text>Error: {{@error.message}}</Text>
</template>

const Child: TOC<{ Args: { label: string } }> = <template>
  <Text>Dynamic child: {{@label}}</Text>
</template>

export class ConsumerApp extends Component {
  @tracked count = 0

  captureBox = (_el: BoxRenderable) => {}
  captureText = (_el: TextRenderable) => {}

  constructor(owner: any, args: Record<string, never>) {
    super(owner, args)
    const renderer = useRenderer(this)
    useKeyboard(this, () => {
      this.count++
    })
    void renderer.width
  }

  <template>
    <Box @flexDirection="column" @style={{hash border=true width=24 height=8}}>
      <Text>Count: {{this.count}}</Text>
      <Dynamic @component={{Child}} @props={{hash label="ok"}} />
      <ErrorBoundary @component={{Child}} @args={{hash label="safe"}} @fallback={{Fallback}} />
      <Portal>
        <Text>Overlay</Text>
      </Portal>
      <box flexDirection="row" {{ref this.captureBox}}><text>lowercase</text></box>
      {{! @glint-expect-error: <box> resolves to BoxRenderable via glint.d.ts, not TextRenderable }}
      <box {{ref this.captureText}} />
    </Box>
  </template>
}

export function render() {
  return testRender(ConsumerApp, { width: 30, height: 10 })
}
`,
  )
}

async function writeNodeTest(nodeDir: string): Promise<void> {
  // Raw .gjs and .gts files executed via `node --import @opentui/ember/node-loader`.
  writeFileSync(
    join(nodeDir, "badge.gjs"),
    `import { Text } from ${JSON.stringify(packageJson.name)}

export default <template>
  <Text>[{{@tag}}]</Text>
</template>
`,
  )

  writeFileSync(
    join(nodeDir, "app.gts"),
    `import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { hash } from "@ember/helper"
import { Box, Text, testRender } from ${JSON.stringify(packageJson.name)}
import Badge from "./badge.gjs"

export class LoaderApp extends Component {
  @tracked items = ["Hello"]
  @tracked showTail = false

  <template>
    <Box @flexDirection="column" @style={{hash width=24 height=8}}>
      {{#each this.items as |item|}}
        <Text>{{item}}</Text>
      {{/each}}
      {{#if this.showTail}}
        <Text>LoaderNode</Text>
      {{/if}}
      <Badge @tag="gts" />
    </Box>
  </template>
}

export async function runLoaderSmoke() {
  const setup = await testRender(LoaderApp, { width: 24, height: 8 })
  await setup.renderOnce()
  const frame = setup.captureCharFrame()
  setup.renderer.destroy()
  await setup.renderer.closed
  return frame
}
`,
  )

  writeFileSync(
    join(nodeDir, "node-loader-smoke.mjs"),
    `import assert from "node:assert/strict"
import { runLoaderSmoke } from "./app.gts"

process.exitCode = 1
const frame = await runLoaderSmoke()
assert.match(frame, /Hello/)
assert.match(frame, /\\[gts\\]/)
process.exitCode = 0
console.log("Node --import @opentui/ember/node-loader smoke test passed")
`,
  )

  const precompiledFixture = await transformEmberSource(
    `import { tracked } from "@glimmer/tracking"
import { Box, Text, testRender } from ${JSON.stringify(packageJson.name)}

class AppState {
  @tracked items: string[] = ["Hello"]
  @tracked showTail: boolean = false
}

const state = new AppState()
const App = <template>
  <Box @flexDirection="column">
    {{#each state.items as |item|}}
      <Text>{{item}}</Text>
    {{/each}}
    {{#if state.showTail}}
      <Text>World</Text>
    {{/if}}
  </Box>
</template>

export async function run() {
  const setup = await testRender(App, { width: 24, height: 8 })
  await setup.renderOnce()
  const first = setup.captureCharFrame()
  state.items = ["Hello", "NodeZeroLoader"]
  state.showTail = true
  await setup.settled()
  await setup.renderOnce()
  const second = setup.captureCharFrame()
  setup.renderer.destroy()
  await setup.renderer.closed
  return { first, second }
}
`,
    { filename: join(nodeDir, "precompiled-fixture.gts") },
  )
  writeFileSync(join(nodeDir, "precompiled-fixture.mjs"), precompiledFixture)

  // Zero-loader Node smoke test (no --import loader; imports dist/index.js directly).
  writeFileSync(
    join(nodeDir, "index.mjs"),
    `import assert from "node:assert/strict"
import { run } from "./precompiled-fixture.mjs"

process.exitCode = 1
const emberRuntime = await import(${JSON.stringify(packageJson.name)})
const componentsRuntime = await import(${JSON.stringify(`${packageJson.name}/components`)})
const testUtilsRuntime = await import(${JSON.stringify(`${packageJson.name}/test-utils`)})

assert.equal(typeof emberRuntime.testRender, "function")
assert.equal(typeof emberRuntime.render, "function")
assert.equal(typeof emberRuntime.createRoot, "function")
assert.equal(componentsRuntime.getComponentCatalogue(), emberRuntime.getComponentCatalogue())
assert.equal(testUtilsRuntime.testRender, emberRuntime.testRender)

const result = await run()
assert.match(result.first, /Hello/)
assert.doesNotMatch(result.first, /World/)
assert.match(result.second, /Hello/)
assert.match(result.second, /NodeZeroLoader/)
assert.match(result.second, /World/)

const expectBunOnlyFailure = async (specifier, expectedMessage) => {
  await assert.rejects(import(specifier), (error) => {
    return error instanceof Error && error.message.includes(expectedMessage)
  })
}

await expectBunOnlyFailure(${JSON.stringify(`${packageJson.name}/preload`)}, ${JSON.stringify(`${packageJson.name}/preload is Bun-only`)})
await expectBunOnlyFailure(${JSON.stringify(`${packageJson.name}/bun-plugin`)}, ${JSON.stringify(`${packageJson.name}/bun-plugin is Bun-only`)})
await expectBunOnlyFailure(
  ${JSON.stringify(`${packageJson.name}/runtime-plugin-support`)},
  ${JSON.stringify(`${packageJson.name}/runtime-plugin-support is Bun-only`)},
)
await expectBunOnlyFailure(
  ${JSON.stringify(`${packageJson.name}/runtime-plugin-support/configure`)},
  ${JSON.stringify(`${packageJson.name}/runtime-plugin-support/configure is Bun-only`)},
)

process.exitCode = 0
console.log("Node ember dist smoke test passed")
`,
  )
}

function writeBunTest(bunDir: string): void {
  writeFileSync(
    join(bunDir, "fixture.bun.gjs"),
    `import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { Box, Text, testRender } from ${JSON.stringify(packageJson.name)}

class GjsApp extends Component {
  @tracked label = "BunGjs"

  <template>
    <Box>
      <Text>{{this.label}}</Text>
    </Box>
  </template>
}

export async function run() {
  const setup = await testRender(GjsApp, { width: 20, height: 4 })
  await setup.renderOnce()
  const frame = setup.captureCharFrame()
  setup.renderer.destroy()
  await setup.renderer.closed
  if (!frame.includes("BunGjs")) {
    throw new Error("Expected BunGjs in frame")
  }
}
`,
  )

  writeFileSync(
    join(bunDir, "fixture.bun.gts"),
    `import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { hash } from "@ember/helper"
import { Box, Text, testRender } from ${JSON.stringify(packageJson.name)}

export class GtsApp extends Component {
  @tracked count: number = 1

  <template>
    <Box @style={{hash border=true width=18 height=5}}>
      <Text>BunGts:{{this.count}}</Text>
    </Box>
  </template>
}

export async function run() {
  const setup = await testRender(GtsApp, { width: 20, height: 6 })
  await setup.renderOnce()
  const frame = setup.captureCharFrame()
  setup.renderer.destroy()
  await setup.renderer.closed
  if (!frame.includes("BunGts:1")) {
    throw new Error("Expected BunGts:1 in frame")
  }
}
`,
  )

  writeFileSync(
    join(bunDir, "index.bun.mjs"),
    `import assert from "node:assert/strict"

import { ensureRuntimePluginSupport } from ${JSON.stringify(`${packageJson.name}/runtime-plugin-support/configure`)}
import { Box, Text, getComponentCatalogue, testRender } from ${JSON.stringify(packageJson.name)}
import { getComponentCatalogue as getComponentsEntrypointCatalogue } from ${JSON.stringify(`${packageJson.name}/components`)}
import { testRender as testUtilsRender } from ${JSON.stringify(`${packageJson.name}/test-utils`)}
import { setComponentTemplate } from "@ember/component"
import templateOnly from "@ember/component/template-only"
import { precompileTemplate } from "@ember/template-compilation"

assert.equal(getComponentsEntrypointCatalogue(), getComponentCatalogue())
assert.equal(testUtilsRender, testRender)

const Plain = setComponentTemplate(
  precompileTemplate("<Box><Text>PlainBun</Text></Box>", { strictMode: true, scope: () => ({ Box, Text }) }),
  templateOnly(),
)
const setup = await testRender(Plain, { width: 20, height: 4 })
await setup.renderOnce()
assert.match(setup.captureCharFrame(), /PlainBun/)
setup.renderer.destroy()
await setup.renderer.closed

ensureRuntimePluginSupport()
await import("./fixture.bun.gjs").then((fixture) => fixture.run())
await import("./fixture.bun.gts").then((fixture) => fixture.run())

console.log("Bun ember dist smoke test passed")
`,
  )
}

function assertNodeStaticImportFailure(
  nodeDir: string,
  importedName: string,
  specifier: string,
  expectedMessage: string,
): void {
  const result = runCommandExpectFailure(
    nodePath,
    ["--input-type=module", "-e", `import { ${importedName} } from ${JSON.stringify(specifier)}`],
    nodeDir,
    `Expected static Node import of ${specifier} to fail`,
  )

  const output = `${result.stdout.toString("utf8")}\n${result.stderr.toString("utf8")}`

  if (output.includes("does not provide an export named")) {
    throw new Error(`Static Node import of ${specifier} failed before the Bun-only stub could run`)
  }

  if (!output.includes(expectedMessage)) {
    throw new Error(`Static Node import of ${specifier} did not report the expected Bun-only error`)
  }
}

function extractTarball(tarballPath: string, destinationDir: string): void {
  mkdirSync(destinationDir, { recursive: true })
  runCommand(
    "tar",
    ["-xzf", tarballPath, "--strip-components=1", "-C", destinationDir],
    destinationDir,
    `Failed to extract tarball ${tarballPath}`,
    { stdio: "pipe" },
  )
}

function linkWorkspaceNodeModulesFallback(
  nodeDir: string,
  emberTarball: string,
  coreTarball: string,
  nativeTarball: string,
): void {
  const nodeModulesDir = join(nodeDir, "node_modules")
  mkdirSync(join(nodeModulesDir, "@opentui"), { recursive: true })

  extractTarball(emberTarball, join(nodeModulesDir, "@opentui", "ember"))
  extractTarball(coreTarball, join(nodeModulesDir, "@opentui", "core"))
  extractTarball(nativeTarball, join(nodeModulesDir, "@opentui", nativePackageName.replace("@opentui/", "")))

  const searchNodeModulesDirs = [
    join(rootDir, "node_modules"),
    join(coreRootDir, "node_modules"),
    join(workspaceRoot, "node_modules"),
  ]

  const linkedNames = new Set<string>(["@opentui"])
  for (const sourceDir of searchNodeModulesDirs) {
    if (!existsSync(sourceDir)) continue
    for (const entry of readdirSync(sourceDir)) {
      if (entry.startsWith(".")) continue
      if (entry.startsWith("@")) {
        const scopeDir = join(sourceDir, entry)
        if (!lstatSync(scopeDir).isDirectory()) continue
        const targetScopeDir = join(nodeModulesDir, entry)
        mkdirSync(targetScopeDir, { recursive: true })
        for (const scopedPkg of readdirSync(scopeDir)) {
          const fullScopedName = `${entry}/${scopedPkg}`
          if (linkedNames.has(fullScopedName)) continue
          if (
            entry === "@opentui" &&
            (scopedPkg === "ember" || scopedPkg === "core" || scopedPkg.startsWith("core-"))
          ) {
            continue
          }
          const targetPath = join(targetScopeDir, scopedPkg)
          if (!existsSync(targetPath)) {
            symlinkSync(realpathSync(join(scopeDir, scopedPkg)), targetPath, "dir")
            linkedNames.add(fullScopedName)
          }
        }
      } else {
        if (linkedNames.has(entry)) continue
        const targetPath = join(nodeModulesDir, entry)
        if (!existsSync(targetPath)) {
          symlinkSync(realpathSync(join(sourceDir, entry)), targetPath, "dir")
          linkedNames.add(entry)
        }
      }
    }
  }
}

function installConsumer(
  nodeDir: string,
  emberTarball: string,
  coreTarball: string,
  nativeTarball: string,
  npmEnv: NodeJS.ProcessEnv,
): { usedOfflineFallback: boolean } {
  if (!offlineOnly) {
    const installResult = spawnSync("npm", ["install", "--ignore-scripts", "--no-package-lock"], {
      cwd: nodeDir,
      env: {
        ...npmEnv,
        npm_config_fetch_retries: "0",
        npm_config_fetch_timeout: "5000",
      },
      stdio: "pipe",
      timeout: process.env.CI ? commandTimeoutMs : 20_000,
    })

    if (installResult.status === 0) {
      return { usedOfflineFallback: false }
    }

    const output = `${installResult.stdout?.toString("utf8") ?? ""}\n${installResult.stderr?.toString("utf8") ?? ""}`
    const isOfflineFailure =
      installResult.error?.name === "TimeoutError" ||
      /ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EACCES|EPERM|network|getaddrinfo|offline|timed out|request to https?:\/\/|Found:\s+\S+@undefined/i.test(
        output,
      )

    if (!isOfflineFailure) {
      process.stderr.write(output)
      throw new Error("Node dist test install failed")
    }

    console.warn(
      "npm install unavailable (offline/sandboxed environment); extracting packed tarballs with workspace node_modules fallback",
    )
  }

  linkWorkspaceNodeModulesFallback(nodeDir, emberTarball, coreTarball, nativeTarball)
  return { usedOfflineFallback: true }
}

function installAndTest(
  nodeDir: string,
  emberTarball: string,
  coreTarball: string,
  nativeTarball: string,
  npmEnv: NodeJS.ProcessEnv,
): void {
  const { usedOfflineFallback } = installConsumer(nodeDir, emberTarball, coreTarball, nativeTarball, npmEnv)

  const emberTscBin = join(nodeDir, "node_modules", ".bin", "ember-tsc")
  const emberTscJs = join(nodeDir, "node_modules", "@glint", "ember-tsc", "bin", "ember-tsc.js")
  if (existsSync(emberTscBin)) {
    runCommand(emberTscBin, ["--noEmit"], nodeDir, "Node dist consumer typecheck failed")
  } else if (existsSync(emberTscJs)) {
    runCommand("bun", [emberTscJs, "--noEmit"], nodeDir, "Node dist consumer typecheck failed")
  } else {
    runCommand("npm", ["exec", "--", "ember-tsc", "--noEmit"], nodeDir, "Node dist consumer typecheck failed")
  }

  runCommand(
    "bun",
    ["--preload", `${packageJson.name}/preload`, "index.bun.mjs"],
    nodeDir,
    "Bun ember dist smoke tests failed",
  )

  const nodeRealDir = realpathSync(nodeDir)
  const nodePermissionDirs = [...new Set([nodeDir, nodeRealDir, ...(usedOfflineFallback ? [workspaceRoot] : [])])]
  const nodeFfiArgs = [
    "--disable-warning=SecurityWarning",
    "--disable-warning=ExperimentalWarning",
    "--permission",
    ...nodePermissionDirs.map((path) => `--allow-fs-read=${path}`),
    ...nodePermissionDirs.map((path) => `--allow-fs-write=${path}`),
    "--allow-ffi",
    "--experimental-ffi",
  ]

  // Zero-loader Node smoke check: plain import of @opentui/ember
  runCommand(
    nodePath,
    [...nodeFfiArgs, "-e", `import(${JSON.stringify(packageJson.name)})`],
    nodeDir,
    "Node import smoke check failed",
  )

  // Zero-loader Node smoke test: compiled .gts + exports + Bun-only stub errors
  runCommand(nodePath, [...nodeFfiArgs, "index.mjs"], nodeDir, "Node zero-loader ember dist smoke tests failed")

  // Node smoke test with @opentui/ember/node-loader on raw .gjs / .gts
  runCommand(
    nodePath,
    [...nodeFfiArgs, "--import", `${packageJson.name}/node-loader`, "node-loader-smoke.mjs"],
    nodeDir,
    "Node --import @opentui/ember/node-loader smoke tests failed",
  )

  assertNodeStaticImportFailure(
    nodeDir,
    "createEmberTransformPlugin",
    `${packageJson.name}/bun-plugin`,
    `${packageJson.name}/bun-plugin is Bun-only`,
  )
  assertNodeStaticImportFailure(
    nodeDir,
    "ensureRuntimePluginSupport",
    `${packageJson.name}/runtime-plugin-support`,
    `${packageJson.name}/runtime-plugin-support is Bun-only`,
  )
  assertNodeStaticImportFailure(
    nodeDir,
    "ensureRuntimePluginSupport",
    `${packageJson.name}/runtime-plugin-support/configure`,
    `${packageJson.name}/runtime-plugin-support/configure is Bun-only`,
  )
}

let tempRoot: string | undefined

try {
  ensureBuildArtifacts()

  tempRoot = mkdtempSync(join(tmpdir(), "opentui-ember-dist-test-"))
  const packDir = join(tempRoot, "packs")
  const nodeDir = join(tempRoot, "node")
  const npmCacheDir = join(tempRoot, ".npm-cache")
  const npmLogsDir = join(tempRoot, ".npm-logs")
  const npmEnv: NodeJS.ProcessEnv = {
    ...process.env,
    npm_config_cache: npmCacheDir,
    npm_config_logs_dir: npmLogsDir,
  }

  mkdirSync(packDir, { recursive: true })
  mkdirSync(nodeDir, { recursive: true })
  mkdirSync(npmCacheDir, { recursive: true })
  mkdirSync(npmLogsDir, { recursive: true })

  const coreTarball = packArtifact(coreDistDir, packDir, npmEnv)
  const nativeTarball = packArtifact(nativePackageDir, packDir, npmEnv)
  const emberTarball = packArtifact(distDir, packDir, npmEnv)

  writeConsumerPackage(nodeDir, emberTarball, coreTarball, nativeTarball)
  writeTypecheckFixture(nodeDir)
  await writeNodeTest(nodeDir)
  writeBunTest(nodeDir)

  installAndTest(nodeDir, emberTarball, coreTarball, nativeTarball, npmEnv)

  if (!keepTemp) {
    rmSync(tempRoot, { recursive: true, force: true })
    tempRoot = undefined
  }

  console.log("Packed ember dist smoke tests passed")
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  if (tempRoot) {
    console.error(`Dist test workspace kept at ${tempRoot}`)
  }
  process.exit(1)
}
