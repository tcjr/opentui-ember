import { createTestRenderer, type TestRendererOptions, type TestRendererSetup } from "@opentui/core/testing"
import { createRoot, settled, type EmberComponent, type EmberRoot, type RenderOptions } from "./runtime/mount.js"

export interface EmberTestRendererSetup extends TestRendererSetup {
  settled: typeof settled
  unmount: () => void
}

export async function testRender(
  component: EmberComponent,
  testRendererOptions: TestRendererOptions = {},
  renderOptions: RenderOptions = {},
): Promise<EmberTestRendererSetup> {
  const testSetup = await createTestRenderer({
    ...testRendererOptions,
    onDestroy: () => {
      testRendererOptions.onDestroy?.()
    },
  })

  const root: EmberRoot = createRoot(testSetup.renderer)
  try {
    root.render(component, renderOptions.args)
    await settled()
  } catch (error) {
    root.unmount()
    if (!testSetup.renderer.isDestroyed) {
      testSetup.renderer.destroy()
    }
    throw error
  }

  return {
    ...testSetup,
    settled,
    unmount: root.unmount,
  }
}

export { settled }
