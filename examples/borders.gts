import { createCliRenderer } from "@opentui/core"
import { Box, createRoot, Text } from "@opentui/ember"

export const App = <template>
  <Box @flexDirection="row">
    <Box @border={{true}} @borderStyle="single">
      <Text @content="Single" />
    </Box>
    <Box @border={{true}} @borderStyle="double">
      <Text @content="Double" />
    </Box>
    <Box @border={{true}} @borderStyle="rounded">
      <Text @content="Rounded" />
    </Box>
    <Box @border={{true}} @borderStyle="heavy">
      <Text @content="Heavy" />
    </Box>
  </Box>
</template>

if (import.meta.main) {
  const renderer = await createCliRenderer()
  createRoot(renderer).render(App)
}
