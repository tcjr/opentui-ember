import { spawnSync, type SpawnSyncReturns } from "node:child_process"
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"
import { ModuleKind, ScriptTarget, transpileModule } from "typescript"
import { createEmberTransformPlugin } from "./ember-plugin.js"
import { transformEmberSource } from "./ember-transform.js"

interface PackageJson {
  name: string
  version: string
  description?: string
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const rootDir = resolve(__dirname, "..")
const packageJson: PackageJson = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf8"))

const args = process.argv.slice(2)
const isDev = args.includes("--dev")
const isCi = args.includes("--ci")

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
    entrypoints: [join(rootDir, options.entryPoint ?? "index.ts")],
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

// ember-tsc emits `foo.d.ts` for `foo.gts` but keeps `./foo.gts` import specifiers, which resolve to nothing in dist.
const templateModuleSpecifier = /(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.{1,2}\/[^"']*)\.g[jt]s\2/g

const rewriteTemplateModuleSpecifiers = (dir: string): void => {
  for (const entry of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
    if (!entry.endsWith(".d.ts")) continue
    const file = join(dir, entry)
    const text = readFileSync(file, "utf8")
    const rewritten = text.replace(templateModuleSpecifier, "$1$2$3.js$2")
    if (rewritten !== text) writeFileSync(file, rewritten)
  }
}

const requiredFields: (keyof PackageJson)[] = ["name", "version", "description"]
const missingRequired = requiredFields.filter((field) => !packageJson[field])
if (missingRequired.length > 0) {
  console.error(`Error: Missing required fields in package.json: ${missingRequired.join(", ")}`)
  process.exit(1)
}

console.log(`Building ${packageJson.name} library${isDev ? " (dev mode)" : ""}...`)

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
  BoldSpanRenderable,
  ItalicSpanRenderable,
  LineBreakRenderable,
  LinkRenderable,
  SpanRenderable,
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
  rewriteTemplateModuleSpecifiers(distDir)
  console.log("TypeScript declarations generated")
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

console.log("Library built at:", distDir)
