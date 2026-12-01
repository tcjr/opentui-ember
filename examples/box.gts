import { createCliRenderer } from "@opentui/core"
import { Box, createRoot, Text } from "@opentui/ember"

export const App = <template>
  <Box @flexDirection="column">
    <Text @attributes={{1}} @content="Box Examples" />
    <Box @border={{true}}>
      <Text @content="1. Standard Box" />
    </Box>
    <Box @border={{true}} @title="Title">
      <Text @content="2. Box with Title" />
    </Box>
    <Box @border={{true}} @title="Colorful title" @titleColor="#ff0000">
      <Text @content="3 Box with Title" />
    </Box>
    <Box @border={{true}} @borderColor="transparent" @title="Colorful title" @titleColor="#ff0000">
      <Text @content="4 Box with NO borders but visible colorful title" />
    </Box>
    <Box @border={{true}} @backgroundColor="blue">
      <Text @content="5. Box with Background Color" />
    </Box>
    <Box @border={{true}} @padding={{1}}>
      <Text @content="6. Box with Padding" />
    </Box>
    <Box @border={{true}} @margin={{1}}>
      <Text @content="7. Box with Margin" />
    </Box>
    <Box @border={{true}} @alignItems="center">
      <Text @content="8. Centered Text" />
    </Box>
    <Box @border={{true}} @justifyContent="center" @height={{5}}>
      <Text @content="9. Justified Center" />
    </Box>
    <Box @border={{true}} @title="Nested Boxes" @backgroundColor="red">
      <Box @border={{true}} @backgroundColor="blue">
        <Text @content="10. Nested Box" />
      </Box>
    </Box>
  </Box>
</template>

if (import.meta.main) {
  const renderer = await createCliRenderer()
  createRoot(renderer).render(App)
}
