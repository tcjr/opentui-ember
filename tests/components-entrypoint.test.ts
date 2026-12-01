import { afterEach, describe, expect, it } from "bun:test"
import { setComponentTemplate } from "@ember/component"
import templateOnly from "@ember/component/template-only"
import { precompileTemplate } from "@ember/template-compilation"
import { BoxRenderable } from "@opentui/core"
import {
  baseComponents as rootBaseComponents,
  extend as rootExtend,
  getComponentCatalogue as getRootComponentCatalogue,
  testRender,
} from "../index.js"
import {
  baseComponents as entrypointBaseComponents,
  extend as entrypointExtend,
  getComponentCatalogue as getComponentsEntrypointCatalogue,
} from "../components.js"

let testSetup: Awaited<ReturnType<typeof testRender>> | undefined

describe("components entrypoint", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = undefined
    }
  })

  it("shares the root component catalogue and baseComponents", () => {
    expect(getComponentsEntrypointCatalogue()).toBe(getRootComponentCatalogue())
    expect(entrypointBaseComponents).toBe(rootBaseComponents)
    expect(entrypointExtend).toBe(rootExtend)
  })

  it("exposes all core layout, widget, and text modifier keys", () => {
    const catalogue = getComponentsEntrypointCatalogue()
    for (const key of [
      "box",
      "text",
      "code",
      "diff",
      "markdown",
      "input",
      "select",
      "textarea",
      "scrollbox",
      "ascii-font",
      "ascii_font",
      "tab-select",
      "tab_select",
      "line-number",
      "line_number",
      "image",
      "video",
      "span",
      "br",
      "b",
      "strong",
      "i",
      "em",
      "u",
      "a",
    ]) {
      expect(catalogue[key]).toBeDefined()
    }
  })

  it("extends catalogue from components entrypoint and renders lowercase intrinsic tags", async () => {
    class CustomEntrypointWidget extends BoxRenderable {}
    entrypointExtend({ "custom-entrypoint-widget": CustomEntrypointWidget })

    expect(getRootComponentCatalogue()["custom-entrypoint-widget"]).toBe(CustomEntrypointWidget)

    const App = setComponentTemplate(
      precompileTemplate(
        `<custom-entrypoint-widget border width={{20}} height={{4}}><text>Entrypoint OK</text></custom-entrypoint-widget>`,
        { strictMode: true },
      ),
      templateOnly(),
    )

    testSetup = await testRender(App, { width: 24, height: 6 })
    await testSetup.renderOnce()

    const rootChildren = testSetup.renderer.root.getChildren()
    expect(rootChildren).toHaveLength(1)
    expect(rootChildren[0]).toBeInstanceOf(CustomEntrypointWidget)
    expect(testSetup.captureCharFrame()).toContain("Entrypoint OK")
  })
})
