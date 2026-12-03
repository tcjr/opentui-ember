import { describe, expect, it } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import * as componentsExports from "../components.js"
import * as rootExports from "../index.js"

const testParentDir = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const packageDir = existsSync(join(testParentDir, "index.ts")) ? testParentDir : resolve(testParentDir, "..")

function collectSourceFiles(dir: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__") continue
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath))
    } else if (entry.isFile() && /\.(?:ts|gts|js|gjs)$/.test(entry.name)) {
      results.push(fullPath)
    }
  }
  return results
}

describe("components entrypoint", () => {
  it("re-exports the root text modifier renderables", () => {
    for (const [name, value] of Object.entries(componentsExports)) {
      expect(rootExports[name as keyof typeof rootExports], name).toBe(value)
    }
  })

  it("uses only public Ember/Glimmer APIs and omits removed private-internal exports", () => {
    const files = [
      join(packageDir, "index.ts"),
      join(packageDir, "components.ts"),
      ...collectSourceFiles(join(packageDir, "src")),
    ]
    const forbiddenPatterns = [
      /from\s+["']@glimmer\/(?:manager|runtime|reference|validator|interfaces)/,
      /from\s+["'](?:@ember\/-internals|ember\/-private)/,
      /from\s+["']@glint\/[^"']*-private/,
      /\b_backburner\b/,
      /\.prototype\.\w+\s*=/,
      /env:\s*\{\s*document\b/,
    ]

    for (const file of files) {
      const source = readFileSync(file, "utf8")
      for (const pattern of forbiddenPatterns) {
        expect(pattern.test(source), `${file} matched forbidden pattern ${pattern}`).toBe(false)
      }
    }

    const exportedNames = Object.keys(rootExports)
    for (const removed of [
      "ErrorBoundary",
      "Dynamic",
      "Slot",
      "createSlot",
      "createEmberSlotRegistry",
      "createTreeSlot",
      "extend",
      "baseComponents",
      "componentCatalogue",
      "getComponentCatalogue",
      "textNodeKeys",
    ]) {
      expect(exportedNames).not.toContain(removed)
    }
  })
})
