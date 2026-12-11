/**
 * End-to-end test of the `create-opentui-ember` quick start.
 *
 * Packs `opentui-ember` and `create-opentui-ember`, scaffolds an app with the
 * packed CLI (as `pnpm create opentui-ember` would), points the app's
 * `opentui-ember` dependency at the local tarball, and then runs everything
 * the generated README promises:
 *
 *   pnpm install, pnpm test, pnpm typecheck, pnpm format:check, pnpm start
 *
 * `pnpm start` runs in a real pseudo-terminal (via scripts/pty-bridge.py); the
 * test waits for the starter screen to render, sends Ctrl-C, and requires a
 * clean exit.
 *
 * All other dependencies resolve from the npm registry with pnpm's default
 * settings, exactly as they would for a new user.
 *
 * Flags:
 *   --skip-build  Reuse the existing dist/ build
 *   --keep-temp   Keep the temp directory for inspection
 *
 * Requires Node >= 26.4, pnpm, and python3 on PATH.
 */

import { spawn, spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

import { requireNode26 } from "./node26.mjs"

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(__dirname, "..")
const createDir = join(rootDir, "packages", "create-opentui-ember")
const ptyBridge = join(__dirname, "pty-bridge.py")
const args = new Set(process.argv.slice(2))
const keepTemp = args.has("--keep-temp")
const skipBuild = args.has("--skip-build")
const commandTimeoutMs = 5 * 60 * 1000
const appName = "my-app"
const starterText = "What will you build?"

const nodePath = requireNode26()

function readJson(path: string): any {
  return JSON.parse(readFileSync(path, "utf8"))
}

function step(message: string): void {
  console.log(`\n▶ ${message}`)
}

/** Runs a command to completion and returns its stdout; throws with all output on failure. */
function run(command: string, commandArgs: string[], cwd: string, what: string): string {
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: commandTimeoutMs,
    env: { ...process.env, CI: process.env.CI ?? "1" },
  })
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`

  if (result.error) {
    throw new Error(`${what} could not run: ${result.error.message}`)
  }
  if (result.status !== 0) {
    let hint = ""
    if (/ERR_PNPM_NO_MATCHING_VERSION/.test(output) && /latest release of .* is/i.test(output)) {
      hint =
        "\nHint: pnpm did not see a version that npm has. This usually means it was published very recently and pnpm's cached registry metadata (or a minimumReleaseAge setting) hides it. Users with a warm pnpm cache would hit the same error until the cache refreshes."
    }
    throw new Error(`${what} failed (exit ${result.status})\n${output}${hint}`)
  }
  return result.stdout ?? ""
}

function packTo(packageDir: string, packDir: string): string {
  const output = run(
    "npm",
    ["pack", "--ignore-scripts", "--pack-destination", packDir],
    packageDir,
    `npm pack in ${packageDir}`,
  )
  const tarball = output.trim().split(/\r?\n/).at(-1)
  if (!tarball) throw new Error(`Could not determine tarball name for ${packageDir}`)
  return join(packDir, tarball)
}

const ANSI_PATTERN =
  // CSI, OSC, DCS/PM/APC, charset selection, and single-character escapes.
  /\x1b\[[0-9;?<>=]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[P^_][^\x1b]*\x1b\\|\x1b[()][0-9A-Za-z]|\x1b[=>78]/g

function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, "")
}

function smokeTestStart(appDir: string): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("python3", [ptyBridge, "100", "30", "pnpm", "start"], {
      cwd: appDir,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, TERM: "xterm-256color", COLORTERM: "truecolor" },
    })

    let output = ""
    let rendered = false
    let settled = false

    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      clearTimeout(renderTimer)
      clearTimeout(exitTimer)
      if (error) {
        child.kill("SIGKILL")
        reject(new Error(`${error.message}\n--- terminal output (ANSI stripped) ---\n${stripAnsi(output).trim()}`))
      } else {
        resolvePromise()
      }
    }

    const renderTimer = setTimeout(
      () => finish(new Error(`pnpm start did not render "${starterText}" within 30s`)),
      30_000,
    )
    let exitTimer: ReturnType<typeof setTimeout> | undefined

    const onData = (chunk: Buffer) => {
      output += chunk.toString("utf8")
      if (!rendered && stripAnsi(output).includes(starterText)) {
        rendered = true
        clearTimeout(renderTimer)
        console.log(`  rendered "${starterText}"; sending Ctrl-C`)
        // Give the renderer a moment to finish its first frame before quitting.
        setTimeout(() => child.stdin.write("\x03"), 250)
        exitTimer = setTimeout(() => finish(new Error("pnpm start did not exit within 10s of Ctrl-C")), 10_000)
      }
    }

    child.stdout.on("data", onData)
    child.stderr.on("data", onData)
    child.on("error", (error) => finish(new Error(`Could not start python3 pty bridge: ${error.message}`)))
    child.on("exit", (code, signal) => {
      if (!rendered) {
        finish(new Error(`pnpm start exited (code ${code}, signal ${signal}) before rendering "${starterText}"`))
      } else if (code !== 0) {
        finish(new Error(`pnpm start exited with code ${code} (signal ${signal}) after Ctrl-C`))
      } else {
        finish()
      }
    })
  })
}

let tempRoot: string | undefined

try {
  if (!skipBuild) {
    step("Building opentui-ember")
    run("bun", ["run", "build"], rootDir, "Build")
  }
  if (!existsSync(join(rootDir, "dist", "index.js"))) {
    throw new Error("Missing dist/index.js. Run `bun run build` first or drop --skip-build.")
  }

  tempRoot = mkdtempSync(join(tmpdir(), "create-opentui-ember-e2e-"))
  // Check tools from outside the repo: pnpm refuses to run here because this repo pins bun.
  run("pnpm", ["--version"], tempRoot, "pnpm (is it installed and on PATH?)")
  run("python3", ["--version"], tempRoot, "python3 (needed for the pty smoke test)")
  const packDir = join(tempRoot, "packs")
  const cliDir = join(tempRoot, "cli")
  const workDir = join(tempRoot, "work")
  for (const dir of [packDir, cliDir, workDir]) mkdirSync(dir, { recursive: true })

  step("Packing opentui-ember and create-opentui-ember")
  const emberTarball = packTo(rootDir, packDir)
  const createTarball = packTo(createDir, packDir)
  console.log(`  ${emberTarball}\n  ${createTarball}`)

  // Run the CLI from its packed tarball, so files missing from "files" are caught.
  run("tar", ["-xzf", createTarball, "--strip-components=1", "-C", cliDir], tempRoot, "Extracting create tarball")

  step(`Scaffolding ${appName} with the packed CLI`)
  run(
    nodePath,
    [join(cliDir, "bin", "create-opentui-ember.js"), appName, "--no-install", "--no-git"],
    workDir,
    "create-opentui-ember",
  )
  const appDir = join(workDir, appName)

  const templateRange = readJson(join(appDir, "package.json")).dependencies?.["opentui-ember"]
  const localVersion = readJson(join(rootDir, "package.json")).version
  if (typeof templateRange !== "string") {
    throw new Error('Generated package.json has no "opentui-ember" dependency')
  }
  if (!Bun.semver.satisfies(localVersion, templateRange)) {
    console.warn(
      `  note: template asks for opentui-ember ${templateRange} but the local package is ${localVersion}. ` +
        "Testing against the local build anyway; bump the version before publishing (see RELEASING.md).",
    )
  }

  // Swap in the local opentui-ember build. Written in the app's Prettier style
  // (single quotes) so `pnpm format:check` doesn't flag this test-only file.
  writeFileSync(join(appDir, "pnpm-workspace.yaml"), `overrides:\n  opentui-ember: 'file:${emberTarball}'\n`)

  step("pnpm install")
  run("pnpm", ["install"], appDir, "pnpm install")

  step("pnpm test")
  run("pnpm", ["test"], appDir, "pnpm test")

  step("pnpm typecheck")
  run("pnpm", ["typecheck"], appDir, "pnpm typecheck")

  step("pnpm format:check")
  run("pnpm", ["format:check"], appDir, "pnpm format:check")

  step("pnpm start (in a pseudo-terminal)")
  await smokeTestStart(appDir)

  console.log("\n✔ create-opentui-ember end-to-end test passed")
} catch (error) {
  console.error(`\n✖ ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
} finally {
  if (tempRoot) {
    if (keepTemp || process.exitCode) {
      console.log(`\nTemp directory kept at ${tempRoot}`)
    } else {
      rmSync(tempRoot, { recursive: true, force: true })
    }
  }
}
