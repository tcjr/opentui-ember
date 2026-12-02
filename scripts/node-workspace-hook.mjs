import { existsSync } from "node:fs"
import { registerHooks } from "node:module"
import { fileURLToPath } from "node:url"

const workspaceDistMap = new Map([
  ["@opentui/core", new URL("../../core/dist/index.node.js", import.meta.url)],
  ["@opentui/core/testing", new URL("../../core/dist/testing.js", import.meta.url)],
  ["@opentui/ember", new URL("../dist/index.js", import.meta.url)],
  ["@opentui/ember/components", new URL("../dist/components.js", import.meta.url)],
  ["@opentui/ember/test-utils", new URL("../dist/src/testing.js", import.meta.url)],
])

const nodeLoaderUrl = new URL("../dist/scripts/node-loader.js", import.meta.url)

const missingDistFiles = [...workspaceDistMap.values(), nodeLoaderUrl].filter((url) => !existsSync(fileURLToPath(url)))
if (missingDistFiles.length > 0) {
  throw new Error(
    `Missing built workspace dist files required for Node execution (${missingDistFiles
      .map((url) => fileURLToPath(url))
      .join(", ")}). Run "bun run build" from the repository root first.`,
  )
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const target = workspaceDistMap.get(specifier)
    if (target) {
      return {
        shortCircuit: true,
        url: target.href,
      }
    }

    return nextResolve(specifier, context)
  },
})

await import(nodeLoaderUrl.href)
