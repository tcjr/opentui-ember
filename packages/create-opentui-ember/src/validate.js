import path from "node:path"

export const MIN_NODE_VERSION = "26.4.0"

const PACKAGE_NAME_RE = /^(?:@[a-z0-9-*~][a-z0-9-*._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/
const SCOPED_INPUT_RE = /^@[^/]+\/[^/]+$/

export function parseNodeVersion(version) {
  if (typeof version !== "string") {
    return null
  }

  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version.trim())
  if (match === null) {
    return null
  }

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  }
}

export function isSupportedNodeVersion(version, minVersion = MIN_NODE_VERSION) {
  const actual = parseNodeVersion(version)
  const minimum = parseNodeVersion(minVersion)
  if (actual === null || minimum === null) {
    return false
  }

  if (actual.major !== minimum.major) {
    return actual.major > minimum.major
  }

  if (actual.minor !== minimum.minor) {
    return actual.minor > minimum.minor
  }

  return actual.patch >= minimum.patch
}

export function validatePackageName(name) {
  if (!name || typeof name !== "string") {
    return "Project name cannot be empty."
  }

  if (name.length > 214) {
    return "Project name must be 214 characters or fewer."
  }

  if (name !== name.toLowerCase()) {
    return `Project name "${name}" must be lowercase.`
  }

  if (!PACKAGE_NAME_RE.test(name)) {
    return `Project name "${name}" is not a valid npm package name (use lowercase letters, numbers, hyphens, underscores, or dots).`
  }

  return null
}

export function toValidPackageName(input) {
  const sanitized = input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/^[._]+/, "")
    .replace(/[^a-z0-9-~._]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")

  return sanitized || "my-opentui-app"
}

export function resolveTarget(rawInput, cwd = process.cwd()) {
  const trimmed = rawInput.trim().replace(/[\\/]+$/, "")
  if (!trimmed) {
    throw new Error("Project name cannot be empty.")
  }

  const targetDir = path.resolve(cwd, trimmed)
  const relativeDir = path.relative(cwd, targetDir) || "."
  const isCurrentDir = trimmed === "."

  let packageName
  if (isCurrentDir) {
    packageName = toValidPackageName(path.basename(targetDir))
  } else if (SCOPED_INPUT_RE.test(trimmed)) {
    packageName = trimmed
  } else {
    packageName = path.basename(targetDir)
  }

  const validationError = validatePackageName(packageName)
  if (validationError) {
    throw new Error(validationError)
  }

  return {
    targetDir,
    relativeDir,
    packageName,
    isCurrentDir,
  }
}
