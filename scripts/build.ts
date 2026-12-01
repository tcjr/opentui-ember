import { spawnSync, type SpawnSyncReturns } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"
import { ModuleKind, ScriptTarget, transpileModule } from "typescript"
import { createEmberTransformPlugin } from "./ember-plugin.js"
import { transformEmberSource } from "./ember-transform.js"

// `packages/ember/package.json` is the workspace manifest used for repo development.
// This build writes `packages/ember/dist/package.json`, which is the actual published npm manifest.

interface PackageJson {
  name: string
  version: string
  license?: string
  repository?: unknown
  description?: string
  homepage?: string
  author?: string
  bugs?: unknown
  keywords?: string[]
  engines?: Record<string, string>
  module?: string
  main?: string
  types?: string
  type?: string
  exports?: unknown
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const rootDir = resolve(__dirname, "..")
const projectRootDir = resolve(rootDir, "../..")
const licensePath = join(projectRootDir, "LICENSE")
const packageJson: PackageJson = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf8"))

const args = process.argv.slice(2)
const isDev = args.includes("--dev")
const isCi = args.includes("--ci")
const skipCoreBuild = args.includes("--skip-core-build")

const replaceLinks = (text: string): string => {
  return packageJson.homepage
    ? text.replace(
        /(\[.*?\]\()(\.\/.*?\))/g,
        (_, p1: string, p2: string) => `${p1}${packageJson.homepage}/blob/HEAD/${p2.replace("./", "")}`,
      )
    : text
}

interface BunOnlyStubOptions {
  defaultExport?: boolean
}

interface MainBuildOptions {
  entryPoint?: string
  label: string
  outputFile: string
  target: "bun" | "node"
}

const transpileEntryPoint = (entryPoint: string, outputFile: string): void => {
  const sourcePath = join(rootDir, entryPoint)
  const outputPath = join(rootDir, "dist", outputFile)
  const sourceText = readFileSync(sourcePath, "utf8")
  const result = transpileModule(sourceText, {
    compilerOptions: {
      module: ModuleKind.ESNext,
      sourceMap: true,
      target: ScriptTarget.ES2022,
    },
    fileName: sourcePath,
  })

  mkdirSync(dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, result.outputText)
  if (result.sourceMapText) {
    writeFileSync(`${outputPath}.map`, result.sourceMapText)
  }
}

const transpileEmberScriptEntryPoint = async (entryPoint: string, outputFile: string): Promise<void> => {
  const sourcePath = join(rootDir, entryPoint)
  const outputPath = join(rootDir, "dist", outputFile)
  const sourceText = readFileSync(sourcePath, "utf8")
  const compiled = await transformEmberSource(sourceText, { filename: sourcePath })

  mkdirSync(dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, compiled)
}

const buildMainEntryPoint = async (options: MainBuildOptions): Promise<void> => {
  console.log(`Building ${options.label} entry point...`)

  const buildResult = await Bun.build({
    entrypoints: [join(rootDir, options.entryPoint ?? packageJson.module!)],
    external: [...externalDeps],
    outdir: distDir,
    naming: options.outputFile,
    plugins: [createEmberTransformPlugin()],
    sourcemap: "external",
    target: options.target,
  })

  if (!buildResult.success) {
    console.error(`Build failed for ${options.label} entry point:`, buildResult.logs)
    process.exit(1)
  }
}

const writeBunOnlyStub = (
  outputFile: string,
  specifier: string,
  exportNames: string[],
  options: BunOnlyStubOptions = {},
): void => {
  const errorMessage = `${specifier} is Bun-only and is not available in Node.js. Use Bun to import this entrypoint.`
  const namedExports = exportNames
    .map((exportName) => `export function ${exportName}() {\n  return unavailable()\n}`)
    .join("\n\n")
  const defaultExport = options.defaultExport ? "\n\nexport default unavailable()" : ""

  writeFileSync(
    join(rootDir, "dist", outputFile),
    `const errorMessage = ${JSON.stringify(errorMessage)}\n\nfunction unavailable() {\n  throw new Error(errorMessage)\n}\n\n${namedExports}${defaultExport}\n\nunavailable()\n`,
  )
}

const requiredFields: (keyof PackageJson)[] = ["name", "version", "description"]
const missingRequired = requiredFields.filter((field) => !packageJson[field])
if (missingRequired.length > 0) {
  console.error(`Error: Missing required fields in package.json: ${missingRequired.join(", ")}`)
  process.exit(1)
}

console.log(`Building @opentui/ember library${isDev ? " (dev mode)" : ""}...`)

const distDir = join(rootDir, "dist")
rmSync(distDir, { recursive: true, force: true })
mkdirSync(distDir, { recursive: true })

// Do NOT mark @glimmer/component external: it ships bare virtual imports (@ember/component,
// @ember/destroyable, @ember/runloop, @ember/owner) that createEmberTransformPlugin() rewrites to
// ember-source/* so dist/index.js and dist/index.bun.js run with zero loader.
const externalDeps: string[] = [
  ...Object.keys(packageJson.dependencies || {}).filter((dep) => dep !== "@glimmer/component"),
  ...Object.keys(packageJson.peerDependencies || {}),
  "@opentui/core/*",
  "ember-source/*",
  "bun",
]

if (!packageJson.module) {
  console.error("Error: 'module' field not found in package.json")
  process.exit(1)
}

await buildMainEntryPoint({
  label: "Node",
  outputFile: "index.js",
  target: "node",
})

await buildMainEntryPoint({
  label: "Bun",
  outputFile: "index.bun.js",
  target: "bun",
})

console.log("Building components and test-utils entry points...")
writeFileSync(
  join(distDir, "components.js"),
  `export {
  baseComponents,
  BoldSpanRenderable,
  componentCatalogue,
  extend,
  getComponentCatalogue,
  ItalicSpanRenderable,
  LineBreakRenderable,
  LinkRenderable,
  SpanRenderable,
  textNodeKeys,
  UnderlineSpanRenderable,
} from ${JSON.stringify(packageJson.name)}\n`,
)

mkdirSync(join(distDir, "src"), { recursive: true })
writeFileSync(
  join(distDir, "src", "testing.js"),
  `export { settled, testRender } from ${JSON.stringify(packageJson.name)}\n`,
)

console.log("Generating TypeScript declarations...")

const tsconfigBuildPath = join(rootDir, "tsconfig.build.json")

const coreRootDir = resolve(rootDir, "../core")
const corePackageJsonPath = join(coreRootDir, "package.json")

if (!skipCoreBuild && existsSync(corePackageJsonPath)) {
  console.log("Ensuring @opentui/core declarations are up to date...")

  const coreBuildResult: SpawnSyncReturns<Buffer> = spawnSync("bun", ["run", "build:lib"], {
    cwd: coreRootDir,
    stdio: "inherit",
  })

  if (coreBuildResult.status !== 0) {
    console.error("Error: Failed to build @opentui/core declarations required by @opentui/ember")
    process.exit(1)
  }
}

const tscResult: SpawnSyncReturns<Buffer> = spawnSync(
  "bunx",
  ["ember-tsc", "-p", tsconfigBuildPath, "--declaration", "--emitDeclarationOnly"],
  {
    cwd: rootDir,
    stdio: "inherit",
  },
)

if (tscResult.status !== 0) {
  if (isCi) {
    console.error("Error: TypeScript declaration generation failed")
    process.exit(1)
  }
  console.warn("Warning: TypeScript declaration generation failed")
} else {
  console.log("TypeScript declarations generated")
}

const glintDtsSource = join(rootDir, "src", "types", "glint.d.ts")
if (existsSync(glintDtsSource)) {
  const glintDtsDest = join(distDir, "src", "types", "glint.d.ts")
  mkdirSync(dirname(glintDtsDest), { recursive: true })
  copyFileSync(glintDtsSource, glintDtsDest)

  const typesIndexDts = join(distDir, "src", "types", "index.d.ts")
  if (existsSync(typesIndexDts)) {
    const content = readFileSync(typesIndexDts, "utf8")
    if (!content.includes("./glint.d.ts")) {
      writeFileSync(typesIndexDts, `/// <reference path="./glint.d.ts" />\n${content}`)
    }
  }

  const rootIndexDts = join(distDir, "index.d.ts")
  if (existsSync(rootIndexDts)) {
    const content = readFileSync(rootIndexDts, "utf8")
    if (!content.includes("./src/types/glint.d.ts")) {
      writeFileSync(rootIndexDts, `/// <reference path="./src/types/glint.d.ts" />\n${content}`)
    }
  }
}

mkdirSync(join(distDir, "scripts"), { recursive: true })

transpileEntryPoint("scripts/ember-plugin.ts", "scripts/ember-plugin.js")
transpileEntryPoint("scripts/ember-transform.ts", "scripts/ember-transform.js")
transpileEntryPoint("scripts/node-loader.ts", "scripts/node-loader.js")
transpileEntryPoint("scripts/preload.ts", "scripts/preload.js")
transpileEntryPoint("scripts/runtime-plugin-support.ts", "scripts/runtime-plugin-support.js")
await transpileEmberScriptEntryPoint(
  "scripts/runtime-plugin-support-configure.ts",
  "scripts/runtime-plugin-support-configure.js",
)

writeBunOnlyStub("scripts/preload.node.js", `${packageJson.name}/preload`, [])
writeBunOnlyStub(
  "scripts/ember-plugin.node.js",
  `${packageJson.name}/bun-plugin`,
  [
    "ensureEmberTransformPlugin",
    "resetEmberTransformPluginState",
    "createEmberTransformPlugin",
    "isEmberVirtualImport",
    "resolveEmberVirtualImport",
  ],
  { defaultExport: true },
)
writeBunOnlyStub("scripts/runtime-plugin-support.node.js", `${packageJson.name}/runtime-plugin-support`, [
  "ensureRuntimePluginSupport",
])
writeBunOnlyStub(
  "scripts/runtime-plugin-support-configure.node.js",
  `${packageJson.name}/runtime-plugin-support/configure`,
  ["ensureRuntimePluginSupport"],
)

const exports = {
  ".": {
    types: "./index.d.ts",
    bun: "./index.bun.js",
    node: "./index.js",
    import: "./index.js",
    default: "./index.js",
  },
  "./components": {
    types: "./components.d.ts",
    import: "./components.js",
    default: "./components.js",
  },
  "./test-utils": {
    types: "./src/testing.d.ts",
    import: "./src/testing.js",
    default: "./src/testing.js",
  },
  "./preload": {
    bun: "./scripts/preload.js",
    node: "./scripts/preload.node.js",
    default: "./scripts/preload.node.js",
  },
  "./bun-plugin": {
    types: "./scripts/ember-plugin.d.ts",
    bun: "./scripts/ember-plugin.js",
    node: "./scripts/ember-plugin.node.js",
    default: "./scripts/ember-plugin.node.js",
  },
  "./node-loader": {
    types: "./scripts/node-loader.d.ts",
    import: "./scripts/node-loader.js",
    default: "./scripts/node-loader.js",
  },
  "./runtime-plugin-support": {
    types: "./scripts/runtime-plugin-support.d.ts",
    bun: "./scripts/runtime-plugin-support.js",
    node: "./scripts/runtime-plugin-support.node.js",
    default: "./scripts/runtime-plugin-support.node.js",
  },
  "./runtime-plugin-support/configure": {
    types: "./scripts/runtime-plugin-support-configure.d.ts",
    bun: "./scripts/runtime-plugin-support-configure.js",
    node: "./scripts/runtime-plugin-support-configure.node.js",
    default: "./scripts/runtime-plugin-support-configure.node.js",
  },
}

// Process dependencies to replace workspace references with actual versions
const processedDependencies = { ...packageJson.dependencies }
if (processedDependencies["@opentui/core"] === "workspace:*") {
  processedDependencies["@opentui/core"] = packageJson.version
}

writeFileSync(
  join(distDir, "package.json"),
  JSON.stringify(
    {
      name: packageJson.name,
      module: "index.js",
      main: "index.js",
      types: "index.d.ts",
      type: packageJson.type,
      version: packageJson.version,
      description: packageJson.description,
      keywords: packageJson.keywords,
      license: packageJson.license,
      author: packageJson.author,
      homepage: packageJson.homepage,
      repository: packageJson.repository,
      bugs: packageJson.bugs,
      engines: packageJson.engines,
      exports,
      dependencies: processedDependencies,
      devDependencies: packageJson.devDependencies,
      peerDependencies: packageJson.peerDependencies,
    },
    null,
    2,
  ),
)

const readmePath = join(rootDir, "README.md")
if (existsSync(readmePath)) {
  writeFileSync(join(distDir, "README.md"), replaceLinks(readFileSync(readmePath, "utf8")))
} else {
  console.warn("Warning: README.md not found in ember package")
}

if (existsSync(licensePath)) {
  copyFileSync(licensePath, join(distDir, "LICENSE"))
} else {
  console.warn("Warning: LICENSE file not found in project root")
}

console.log("Library built at:", distDir)
