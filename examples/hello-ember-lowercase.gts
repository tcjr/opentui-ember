import { createCliRenderer } from "@opentui/core"
import { createRoot } from "@opentui/ember"

export const App = <template>
  <box border="true" padding="2">
    <text>Ember!</text>
  </box>
</template>

if (import.meta.main) {
  const renderer = await createCliRenderer()
  createRoot(renderer).render(App)
}
