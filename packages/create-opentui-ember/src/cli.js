import { readFileSync } from "node:fs"
import { createInterface } from "node:readline/promises"
import { parseArgs } from "node:util"
import { isDirectoryEmpty, scaffoldProject } from "./scaffold.js"
import { isSupportedNodeVersion, MIN_NODE_VERSION, resolveTarget } from "./validate.js"

const PACKAGE_JSON = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
const DEFAULT_PROJECT_NAME = "my-opentui-app"

const HELP_TEXT = `Usage: create-opentui-ember [project-directory] [options]

Create a new OpenTUI + Ember (.gts) terminal app configured for Node.js 26+ and pnpm.

Options:
  --no-install   Skip running pnpm install
  --no-git       Skip initializing a git repository
  -f, --force    Overwrite target directory if it is not empty
  -v, --version  Show version number
  -h, --help     Show this help message

Examples:
  pnpm create opentui-ember my-app
  pnpm create opentui-ember my-app --no-git
`

async function ask(question, { input, output }) {
  const rl = createInterface({ input, output })
  try {
    return await rl.question(question)
  } finally {
    rl.close()
  }
}

export async function runCli(
  argv,
  {
    cwd = process.cwd(),
    nodeVersion = process.versions.node,
    stdin = process.stdin,
    stdout = process.stdout,
    stderr = process.stderr,
    isTTY = Boolean(process.stdin.isTTY && process.stdout.isTTY),
    spawnSyncImpl,
    templateDir,
  } = {},
) {
  const log = (message = "") => stdout.write(`${message}\n`)
  const warn = (message = "") => stderr.write(`${message}\n`)
  const error = (message = "") => stderr.write(`Error: ${message}\n`)

  let parsed
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        "no-install": { type: "boolean", default: false },
        "no-git": { type: "boolean", default: false },
        force: { type: "boolean", short: "f", default: false },
        version: { type: "boolean", short: "v", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    })
  } catch (err) {
    error(err instanceof Error ? err.message : String(err))
    warn('Run "create-opentui-ember --help" for usage.')
    return 1
  }

  const { values, positionals } = parsed

  if (values.help) {
    log(HELP_TEXT.trimEnd())
    return 0
  }

  if (values.version) {
    log(PACKAGE_JSON.version)
    return 0
  }

  if (positionals.length > 1) {
    error(`Expected at most one project directory, got: ${positionals.join(", ")}`)
    warn('Run "create-opentui-ember --help" for usage.')
    return 1
  }

  const nodeSupported = isSupportedNodeVersion(nodeVersion)
  if (!nodeSupported) {
    warn(
      `Warning: Generated apps require Node.js >=${MIN_NODE_VERSION} (detected v${nodeVersion}). Switch to Node ${MIN_NODE_VERSION}+ before running the app or tests.\n`,
    )
  }

  let rawTarget = positionals[0]
  if (!rawTarget) {
    if (!isTTY) {
      error("Please specify a project directory, e.g. pnpm create opentui-ember my-app")
      return 1
    }

    const answer = (await ask(`Project name (${DEFAULT_PROJECT_NAME}): `, { input: stdin, output: stdout })).trim()
    rawTarget = answer || DEFAULT_PROJECT_NAME
  }

  let target
  try {
    target = resolveTarget(rawTarget, cwd)
  } catch (err) {
    error(err instanceof Error ? err.message : String(err))
    return 1
  }

  let force = values.force
  if (!isDirectoryEmpty(target.targetDir) && !force) {
    if (!isTTY) {
      error(`Directory "${target.relativeDir}" is not empty. Pass --force to overwrite it.`)
      return 1
    }

    const confirm = (
      await ask(`Directory "${target.relativeDir}" is not empty. Remove existing files and continue? (y/N) `, {
        input: stdin,
        output: stdout,
      })
    )
      .trim()
      .toLowerCase()

    if (confirm !== "y" && confirm !== "yes") {
      log("Aborted.")
      return 1
    }

    force = true
  }

  let result
  try {
    result = scaffoldProject({
      targetDir: target.targetDir,
      packageName: target.packageName,
      templateDir,
      force,
      skipInstall: values["no-install"],
      skipGit: values["no-git"],
      spawnSyncImpl,
      log,
      warn,
    })
  } catch (err) {
    error(err instanceof Error ? err.message : String(err))
    return 1
  }

  log(`\nSuccess! Created ${result.packageName} at ${result.targetDir}\n`)
  log("Next steps:")
  if (target.relativeDir !== ".") {
    log(`  cd ${target.relativeDir}`)
  }
  if (!nodeSupported) {
    log(`  # ensure Node.js >=${MIN_NODE_VERSION} is active`)
  }
  if (result.install.status !== "completed") {
    log("  pnpm install")
  }
  log("  pnpm start         # run the app")
  log("  pnpm test          # run tests")
  log("  pnpm typecheck     # typecheck .gts files with Glint")
  log("  pnpm format        # format with Prettier")

  return 0
}
