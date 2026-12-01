import { createCliRenderer } from "@opentui/core"
import { Box, createRoot, Text } from "@opentui/ember"

export const App = <template>
  <Box @border={{true}} @padding={{2}}>
    <Text>Ember!</Text>
  </Box>
</template>

if (import.meta.main) {
  const renderer = await createCliRenderer()
  createRoot(renderer).render(App)
}
