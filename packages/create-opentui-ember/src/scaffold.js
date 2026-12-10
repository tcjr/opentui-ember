import { spawnSync } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const TEMPLATE_DIR = fileURLToPath(new URL("../template", import.meta.url))

const RENAME_FILES = {
  _gitignore: ".gitignore",
}

const TEMPLATE_PACKAGE_NAME = "my-opentui-ember-app"
const INITIAL_COMMIT_MESSAGE = "Initial commit"

export function isDirectoryEmpty(dir) {
  if (!existsSync(dir)) {
    return true
  }

  return readdirSync(dir).length === 0
}

export function emptyDirectory(dir) {
  if (!existsSync(dir)) {
    return
  }

  for (const entry of readdirSync(dir)) {
    rmSync(path.join(dir, entry), { recursive: true, force: true })
  }
}

export function copyTemplate(templateDir, targetDir) {
  mkdirSync(targetDir, { recursive: true })

  for (const entry of readdirSync(templateDir, { withFileTypes: true })) {
    const srcPath = path.join(templateDir, entry.name)
    const destName = RENAME_FILES[entry.name] ?? entry.name
    const destPath = path.join(targetDir, destName)

    if (entry.isDirectory()) {
      copyTemplate(srcPath, destPath)
    } else if (entry.isFile()) {
      copyFileSync(srcPath, destPath)
    }
  }
}

export function updateProjectFiles(targetDir, packageName) {
  const packageJsonPath = path.join(targetDir, "package.json")
  const pkg = JSON.parse(readFileSync(packageJsonPath, "utf8"))
  pkg.name = packageName
  writeFileSync(packageJsonPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8")

  const readmePath = path.join(targetDir, "README.md")
  if (existsSync(readmePath)) {
    const readme = readFileSync(readmePath, "utf8")
    const updated = readme.replace(`# ${TEMPLATE_PACKAGE_NAME}`, `# ${packageName}`)
    writeFileSync(readmePath, updated, "utf8")
  }
}

export function runPnpmInstall(targetDir, { spawnSyncImpl = spawnSync } = {}) {
  const pnpmCommand = process.platform === "win32" ? "pnpm.cmd" : "pnpm"
  const result = spawnSyncImpl(pnpmCommand, ["install"], {
    cwd: targetDir,
    stdio: "inherit",
    shell: process.platform === "win32",
  })

  if (result.error) {
    if (result.error.code === "ENOENT") {
      return {
        status: "failed",
        reason: "pnpm is not installed or not on your PATH.",
      }
    }
    return {
      status: "failed",
      reason: `Could not run pnpm install: ${result.error.message}`,
    }
  }

  if (result.status !== 0) {
    return {
      status: "failed",
      reason: `pnpm install exited with code ${result.status ?? "unknown"}.`,
    }
  }

  return { status: "completed" }
}

function runGit(targetDir, args, spawnSyncImpl) {
  return spawnSyncImpl("git", args, {
    cwd: targetDir,
    encoding: "utf8",
    stdio: "pipe",
  })
}

export function initializeGitRepo(targetDir, { spawnSyncImpl = spawnSync } = {}) {
  const inside = runGit(targetDir, ["rev-parse", "--is-inside-work-tree"], spawnSyncImpl)
  if (inside.error) {
    if (inside.error.code === "ENOENT") {
      return { status: "failed", reason: "git is not installed or not on your PATH." }
    }
    return { status: "failed", reason: `Could not run git: ${inside.error.message}` }
  }

  if (inside.status === 0 && inside.stdout?.trim() === "true") {
    return { status: "skipped-inside-repo" }
  }

  const defaultBranch = runGit(targetDir, ["config", "--get", "init.defaultBranch"], spawnSyncImpl)
  const initArgs = defaultBranch.status === 0 ? ["init"] : ["init", "--initial-branch=main"]

  for (const args of [initArgs, ["add", "-A"], ["commit", "-m", INITIAL_COMMIT_MESSAGE]]) {
    const result = runGit(targetDir, args, spawnSyncImpl)
    if (result.error) {
      return { status: "failed", reason: `Could not run git ${args[0]}: ${result.error.message}` }
    }
    if (result.status !== 0) {
      const detail = `${result.stderr ?? ""}\n${result.stdout ?? ""}`.trim()
      if (/Author identity unknown|Please tell me who you are/i.test(detail)) {
        return {
          status: "failed",
          reason:
            'Git author identity is not configured. Run git config --global user.name "Your Name" and git config --global user.email "you@example.com".',
        }
      }
      const firstLine = detail.split("\n").find((line) => line.trim().length > 0) ?? ""
      return {
        status: "failed",
        reason: `git ${args[0]} failed (exit code ${result.status ?? "unknown"})${firstLine ? `: ${firstLine}` : ""}`,
      }
    }
  }

  return { status: "initialized" }
}

export function scaffoldProject({
  targetDir,
  packageName,
  templateDir = TEMPLATE_DIR,
  force = false,
  skipInstall = false,
  skipGit = false,
  spawnSyncImpl = spawnSync,
  log = console.log,
  warn = console.warn,
}) {
  if (!isDirectoryEmpty(targetDir)) {
    if (!force) {
      throw new Error(`Directory "${targetDir}" is not empty. Use --force to overwrite it.`)
    }
    emptyDirectory(targetDir)
  }

  log(`Creating a new OpenTUI + Ember app in ${targetDir}...`)

  copyTemplate(templateDir, targetDir)
  updateProjectFiles(targetDir, packageName)

  let installResult = { status: "skipped" }
  if (!skipInstall) {
    log("\nInstalling dependencies with pnpm...\n")
    installResult = runPnpmInstall(targetDir, { spawnSyncImpl })
    if (installResult.status === "failed") {
      warn(`\nWarning: ${installResult.reason}`)
    }
  }

  let gitResult = { status: "skipped" }
  if (!skipGit) {
    gitResult = initializeGitRepo(targetDir, { spawnSyncImpl })
    if (gitResult.status === "initialized") {
      log("\nInitialized a git repository.")
    } else if (gitResult.status === "skipped-inside-repo") {
      log("\nSkipped git initialization (already inside a git repository).")
    } else if (gitResult.status === "failed") {
      warn(`\nWarning: Skipped git setup (${gitResult.reason})`)
    }
  }

  return {
    targetDir,
    packageName,
    install: installResult,
    git: gitResult,
  }
}
