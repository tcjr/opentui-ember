import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { Writable } from "node:stream"
import test from "node:test"
import { runCli } from "../src/cli.js"
import { checkTemplateDependencies, viewMatchingVersions } from "../scripts/check-template-deps.js"
import { isSupportedNodeVersion, resolveTarget, validatePackageName } from "../src/validate.js"

function createCaptureStream() {
  let content = ""
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      content += chunk.toString("utf8")
      callback()
    },
  })
  return {
    stream,
    read: () => content,
  }
}

async function withTempDir(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), "create-opentui-ember-test-"))
  try {
    return await fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test("isSupportedNodeVersion checks Node >= 26.4.0", () => {
  assert.equal(isSupportedNodeVersion("26.4.0"), true)
  assert.equal(isSupportedNodeVersion("v26.13.0"), true)
  assert.equal(isSupportedNodeVersion("27.0.0"), true)
  assert.equal(isSupportedNodeVersion("26.3.9"), false)
  assert.equal(isSupportedNodeVersion("22.23.5"), false)
  assert.equal(isSupportedNodeVersion("invalid"), false)
})

test("validatePackageName and resolveTarget handle valid and invalid inputs", () => {
  assert.equal(validatePackageName("my-app"), null)
  assert.equal(validatePackageName("@acme/my-tui"), null)
  assert.ok(validatePackageName("MyApp"))
  assert.ok(validatePackageName("bad name"))

  const simple = resolveTarget("my-app", "/tmp/work")
  assert.deepEqual(simple, {
    targetDir: path.resolve("/tmp/work", "my-app"),
    relativeDir: "my-app",
    packageName: "my-app",
    isCurrentDir: false,
  })

  const scoped = resolveTarget("@acme/my-tui", "/tmp/work")
  assert.equal(scoped.packageName, "@acme/my-tui")
  assert.equal(scoped.targetDir, path.resolve("/tmp/work", "@acme/my-tui"))

  const nested = resolveTarget("apps/demo-tui", "/tmp/work")
  assert.equal(nested.packageName, "demo-tui")
  assert.equal(nested.targetDir, path.resolve("/tmp/work", "apps/demo-tui"))

  const currentDir = resolveTarget(".", "/tmp/My Cool App")
  assert.equal(currentDir.packageName, "my-cool-app")
  assert.equal(currentDir.relativeDir, ".")
  assert.equal(currentDir.isCurrentDir, true)

  assert.throws(() => resolveTarget("Invalid Name", "/tmp/work"), /lowercase|valid npm package name/)
})

test("CLI prints help and version", async () => {
  const outHelp = createCaptureStream()
  const errHelp = createCaptureStream()
  const helpCode = await runCli(["--help"], { stdout: outHelp.stream, stderr: errHelp.stream, isTTY: false })
  assert.equal(helpCode, 0)
  assert.match(outHelp.read(), /Usage: create-opentui-ember/)

  const outVer = createCaptureStream()
  const errVer = createCaptureStream()
  const verCode = await runCli(["--version"], { stdout: outVer.stream, stderr: errVer.stream, isTTY: false })
  assert.equal(verCode, 0)
  assert.match(outVer.read().trim(), /^\d+\.\d+\.\d+/)
})

test("CLI scaffolds template files, renames _gitignore, and updates package.json and README", async () => {
  await withTempDir(async (dir) => {
    const out = createCaptureStream()
    const err = createCaptureStream()
    const commands = []

    const fakeSpawn = (command, args) => {
      commands.push([command, ...args])
      if (command === "git" && args[0] === "rev-parse") {
        return { status: 128, stdout: "", stderr: "" }
      }
      if (command === "git" && args[0] === "config") {
        return { status: 1, stdout: "", stderr: "" }
      }
      return { status: 0, stdout: "", stderr: "" }
    }

    const code = await runCli(["my-tui"], {
      cwd: dir,
      nodeVersion: "26.13.0",
      stdout: out.stream,
      stderr: err.stream,
      isTTY: false,
      spawnSyncImpl: fakeSpawn,
    })

    assert.equal(code, 0)
    assert.equal(err.read(), "")

    const projectDir = path.join(dir, "my-tui")
    assert.equal(existsSync(path.join(projectDir, ".gitignore")), true)
    assert.equal(existsSync(path.join(projectDir, "_gitignore")), false)
    assert.equal(existsSync(path.join(projectDir, ".prettierrc.mjs")), true)
    assert.equal(existsSync(path.join(projectDir, ".prettierignore")), true)
    assert.equal(existsSync(path.join(projectDir, "tsconfig.json")), true)
    assert.equal(existsSync(path.join(projectDir, "src/app.gts")), true)
    assert.equal(existsSync(path.join(projectDir, "src/index.gts")), true)
    assert.equal(existsSync(path.join(projectDir, "test/app.test.gts")), true)

    const pkg = JSON.parse(readFileSync(path.join(projectDir, "package.json"), "utf8"))
    assert.equal(pkg.name, "my-tui")

    const readme = readFileSync(path.join(projectDir, "README.md"), "utf8")
    assert.match(readme, /^# my-tui\n/)

    assert.ok(commands.some((cmd) => cmd[0].startsWith("pnpm") && cmd[1] === "install"))
    assert.ok(commands.some((cmd) => cmd[0] === "git" && cmd[1] === "init"))
    assert.match(out.read(), /Success! Created my-tui/)
    assert.match(out.read(), /cd my-tui/)
    assert.doesNotMatch(out.read(), /pnpm install/)
  })
})

test("CLI warns on older Node versions and when pnpm is missing", async () => {
  await withTempDir(async (dir) => {
    const out = createCaptureStream()
    const err = createCaptureStream()

    const fakeSpawn = () => ({
      error: Object.assign(new Error("spawn pnpm ENOENT"), { code: "ENOENT" }),
      status: null,
    })

    const code = await runCli(["old-node-app", "--no-git"], {
      cwd: dir,
      nodeVersion: "22.23.5",
      stdout: out.stream,
      stderr: err.stream,
      isTTY: false,
      spawnSyncImpl: fakeSpawn,
    })

    assert.equal(code, 0)
    assert.match(err.read(), /Node\.js >=26\.4\.0/)
    assert.match(err.read(), /pnpm is not installed/)
    assert.match(out.read(), /pnpm install/)
  })
})

test("CLI refuses non-empty directory without --force and overwrites with --force", async () => {
  await withTempDir(async (dir) => {
    const targetDir = path.join(dir, "existing-app")
    mkdirSync(targetDir, { recursive: true })
    writeFileSync(path.join(targetDir, "stale.txt"), "old")

    const err1 = createCaptureStream()
    const out1 = createCaptureStream()
    const code1 = await runCli(["existing-app", "--no-install", "--no-git"], {
      cwd: dir,
      nodeVersion: "26.13.0",
      stdout: out1.stream,
      stderr: err1.stream,
      isTTY: false,
    })
    assert.equal(code1, 1)
    assert.match(err1.read(), /not empty/)
    assert.equal(existsSync(path.join(targetDir, "stale.txt")), true)

    const err2 = createCaptureStream()
    const out2 = createCaptureStream()
    const code2 = await runCli(["existing-app", "--force", "--no-install", "--no-git"], {
      cwd: dir,
      nodeVersion: "26.13.0",
      stdout: out2.stream,
      stderr: err2.stream,
      isTTY: false,
    })
    assert.equal(code2, 0)
    assert.equal(existsSync(path.join(targetDir, "stale.txt")), false)
    assert.equal(existsSync(path.join(targetDir, "package.json")), true)
  })
})

test("CLI initializes a real git repository when --no-git is not passed", async () => {
  await withTempDir(async (dir) => {
    const out = createCaptureStream()
    const err = createCaptureStream()

    const code = await runCli(["git-app", "--no-install"], {
      cwd: dir,
      nodeVersion: "26.13.0",
      stdout: out.stream,
      stderr: err.stream,
      isTTY: false,
    })

    assert.equal(code, 0)
    const projectDir = path.join(dir, "git-app")
    assert.equal(existsSync(path.join(projectDir, ".git")), true)

    const log = spawnSync("git", ["log", "-1", "--pretty=%s"], { cwd: projectDir, encoding: "utf8" })
    if (log.status === 0) {
      assert.equal(log.stdout.trim(), "Initial commit")
    }
  })
})

test("checkTemplateDependencies reports ranges with no published version", () => {
  const published = { "opentui-ember": ["0.2.0"], "ember-source": ["7.5.0", "7.5.1"] }
  const viewImpl = (name, range) => (range === "^0.3.0" ? [] : (published[name] ?? []))

  assert.deepEqual(
    checkTemplateDependencies(
      { dependencies: { "opentui-ember": "^0.2.0" }, devDependencies: { "ember-source": "^7.5.0" } },
      { viewImpl },
    ),
    [],
  )

  assert.deepEqual(checkTemplateDependencies({ dependencies: { "opentui-ember": "^0.3.0" } }, { viewImpl }), [
    "opentui-ember@^0.3.0 matches no published version",
  ])
})

test("viewMatchingVersions parses npm view output", () => {
  const fake = (result) => () => ({ status: 0, stderr: "", ...result })

  assert.deepEqual(viewMatchingVersions("a", "^1.0.0", { spawnSyncImpl: fake({ stdout: '"1.0.0"\n' }) }), ["1.0.0"])
  assert.deepEqual(viewMatchingVersions("a", "^1.0.0", { spawnSyncImpl: fake({ stdout: '["1.0.0","1.1.0"]' }) }), [
    "1.0.0",
    "1.1.0",
  ])
  assert.deepEqual(viewMatchingVersions("a", "^9.0.0", { spawnSyncImpl: fake({ stdout: "" }) }), [])
  assert.deepEqual(
    viewMatchingVersions("a", "^9.0.0", {
      spawnSyncImpl: fake({ status: 1, stdout: "", stderr: "npm error code ETARGET" }),
    }),
    [],
  )
  assert.throws(
    () => viewMatchingVersions("a", "^1.0.0", { spawnSyncImpl: fake({ status: 1, stdout: "", stderr: "ECONNRESET" }) }),
    /npm view a@\^1\.0\.0 failed/,
  )
})
