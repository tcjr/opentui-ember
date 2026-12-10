import { TextAttributes } from '@opentui/core';
import { AsciiFont, Box, Text } from 'opentui-ember';

const App = <template>
  <Box @alignItems="center" @justifyContent="center" @flexGrow={{1}}>
    <Box @justifyContent="center" @alignItems="flex-end">
      <AsciiFont @font="tiny" @text="OpenTUI" />
      <Text @attributes={{TextAttributes.DIM}}>What will you build?</Text>
    </Box>
  </Box>
</template>;

export default App;
