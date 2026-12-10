import { TextAttributes } from '@opentui/core';
import { AsciiFont, Box, I, Text } from 'opentui-ember';

const App = <template>
  <Box @alignItems="center" @justifyContent="center" @flexGrow={{1}}>
    <Box @alignItems="flex-end">
      <Box @flexDirection="row">
        <AsciiFont @font="tiny" @text="OpenTUI" @color="#FDFDFD" />
        <AsciiFont @font="tiny" @text=" + " @color="#817F7F" />
        <AsciiFont @font="tiny" @text="Ember" @color="#E04E39" />
      </Box>
      <Text @fg="#FDFDFD" @attributes={{TextAttributes.DIM}}>
        <I>What will you build?</I>
      </Text>
    </Box>
  </Box>
</template>;

export default App;
