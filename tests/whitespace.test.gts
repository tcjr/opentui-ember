import { afterEach, describe, expect, it } from "bun:test"
import Component from "@glimmer/component"
import { tracked } from "@glimmer/tracking"
import { B, Box, Br, I, Span, Text, testRender } from "../index.js"

let testSetup: Awaited<ReturnType<typeof testRender>> | undefined

async function renderLines(
  component: object,
  options: { width?: number; height?: number } = {},
): Promise<string[]> {
  if (testSetup) {
    if (!testSetup.renderer.isDestroyed) {
      testSetup.renderer.destroy()
    }
    await testSetup.renderer.closed
    testSetup = undefined
  }
  testSetup = await testRender(component, {
    width: options.width ?? 80,
    height: options.height ?? 10,
  })
  await testSetup.renderOnce()
  return captureLines()
}

function captureLines(): string[] {
  const lines = testSetup!
    .captureCharFrame()
    .split("\n")
    .map((line) => line.trimEnd())
  while (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop()
  }
  return lines
}

describe("Ember Renderer - Template Whitespace (HTML / CSS Semantics)", () => {
  afterEach(async () => {
    if (testSetup) {
      if (!testSetup.renderer.isDestroyed) {
        testSetup.renderer.destroy()
      }
      await testSetup.renderer.closed
      testSetup = undefined
    }
  })

  describe("default white-space: normal", () => {
    it("renders a space when a line break separates a Span and a dynamic expression (issue #1 example 1)", async () => {
      class App extends Component {
        name = "apple"

        <template>
          <Text>
            <Span @fg="red">●</Span>
            {{this.name}}
          </Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["● apple"])
    })

    it("collapses line breaks between elements and mid-text-node wraps to single spaces (issue #1 example 2)", async () => {
      class App extends Component {
        <template>
          <Text>
            <B>Color Picker</B>
            <Span>
              · first part of a long hint ·
              second part
            </Span>
          </Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["Color Picker · first part of a long hint · second part"])
    })

    it("collapses runs of spaces, tabs, and newlines inside a single text node", async () => {
      class App extends Component {
        <template>
          <Text>
            Hello     world
                from		Ember
          </Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["Hello world from Ember"])
    })

    it("trims leading and trailing spaces on the same line as well as across lines", async () => {
      class App extends Component {
        <template>
          <Box @flexDirection="column">
            <Text>   padded text   </Text>
            <Text> located</Text>
            <Text>trailing </Text>
          </Box>
        </template>
      }

      expect(await renderLines(App)).toEqual(["padded text", "located", "trailing"])
    })

    it("trims leading and trailing spaces inside nested inline components at <Text> boundaries", async () => {
      class App extends Component {
        <template>
          <Text><Span>  Hello</Span> <Span>world  </Span></Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["Hello world"])
    })

    it("collapses duplicate spaces across inline element boundaries to a single space", async () => {
      class App extends Component {
        <template>
          <Box @flexDirection="column">
            <Text><B>Bold </B> <I> Italic</I></Text>
            <Text><Span><B>A </B></Span><Span><I> B</I></Span></Text>
            <Text>
              <Span>One</Span>
              <Span>Two</Span>
              <Span>Three</Span>
            </Text>
          </Box>
        </template>
      }

      expect(await renderLines(App)).toEqual(["Bold Italic", "A B", "One Two Three"])
    })

    it("does not insert spaces when inline elements or expressions touch directly", async () => {
      class App extends Component {
        first = "foo"
        second = "bar"

        <template>
          <Box @flexDirection="column">
            <Text><B>foo</B><I>bar</I></Text>
            <Text>{{this.first}}{{this.second}}</Text>
          </Box>
        </template>
      }

      expect(await renderLines(App)).toEqual(["foobar", "foobar"])
    })

    it("respects Handlebars tilde whitespace stripping (~) to glue multiline expressions", async () => {
      class App extends Component {
        punctuation = "!"

        <template>
          <Text>
            <B>Hello</B>
            {{~this.punctuation}}
          </Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["Hello!"])
    })

    it("preserves non-breaking spaces (&nbsp;) without collapsing or trimming them", async () => {
      class App extends Component {
        <template>
          <Box @flexDirection="column">
            <Text>&nbsp;indented</Text>
            <Text>a&nbsp;&nbsp;b</Text>
          </Box>
        </template>
      }

      // OpenTUI may render \u00A0 as a visible space or \u00A0 cell; normalize \u00A0 -> " " for visual check
      const lines = (await renderLines(App)).map((line) => line.replace(/\u00a0/g, " "))
      expect(lines).toEqual([" indented", "a  b"])
    })
  })

  describe("forced line breaks (<Br />)", () => {
    it("trims collapsible whitespace before and after <Br />", async () => {
      class App extends Component {
        <template>
          <Text>
            Line 1
            <Br />
            Line 2
          </Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["Line 1", "Line 2"])
    })

    it("trims same-line spaces around <Br /> and supports consecutive <Br /> blank lines", async () => {
      class App extends Component {
        <template>
          <Text>
            First   <Br />   <Br />   Second
          </Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["First", "", "Second"])
    })
  })

  describe("control flow and custom components inside <Text>", () => {
    it("re-trims leading space when a leading {{#if}} block toggles off and restores space when on", async () => {
      class State {
        @tracked showPrefix = false
      }
      const state = new State()

      class App extends Component {
        state = state
        name = "apple"

        <template>
          <Text>
            {{#if this.state.showPrefix}}
              <B>NEW</B>
            {{/if}}
            {{this.name}}
          </Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["apple"])

      state.showPrefix = true
      await testSetup!.settled()
      await testSetup!.renderOnce()
      expect(captureLines()).toEqual(["NEW apple"])

      state.showPrefix = false
      await testSetup!.settled()
      await testSetup!.renderOnce()
      expect(captureLines()).toEqual(["apple"])
    })

    it("collapses surrounding spaces to one space when a middle {{#if}} block toggles off", async () => {
      class State {
        @tracked showMid = true
      }
      const state = new State()

      class App extends Component {
        state = state

        <template>
          <Text>
            <B>Start</B>
            {{#if this.state.showMid}}
              <Span>Mid</Span>
            {{/if}}
            <I>End</I>
          </Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["Start Mid End"])

      state.showMid = false
      await testSetup!.settled()
      await testSetup!.renderOnce()
      expect(captureLines()).toEqual(["Start End"])
    })

    it("separates multiline {{#each}} items with a single space and trims ends", async () => {
      class App extends Component {
        items = ["a", "b", "c"]

        <template>
          <Text>
            {{#each this.items as |item|}}
              <Span>[{{item}}]</Span>
            {{/each}}
          </Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["[a] [b] [c]"])
    })

    it("handles custom wrapper components that render inline text modifiers", async () => {
      const Dot = <template><Span @fg="red">●</Span></template>

      class App extends Component {
        name = "apple"

        <template>
          <Text>
            <Dot />
            {{this.name}}
          </Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["● apple"])
    })
  })

  describe("dynamic text under default white-space: normal", () => {
    it("collapses newlines and extra whitespace inside dynamic expressions like HTML", async () => {
      class State {
        @tracked text = "  Line A\n    Line B  "
      }
      const state = new State()

      class App extends Component {
        state = state

        <template>
          <Text>{{this.state.text}}</Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["Line A Line B"])

      state.text = "\n  Updated\n\ttext  \n"
      await testSetup!.settled()
      await testSetup!.renderOnce()
      expect(captureLines()).toEqual(["Updated text"])
    })

    it("collapses adjacent spaces when a middle dynamic expression becomes empty", async () => {
      class State {
        @tracked middle = "dear"
      }
      const state = new State()

      class App extends Component {
        state = state

        <template>
          <Text>Hello {{this.state.middle}} world</Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["Hello dear world"])

      state.middle = ""
      await testSetup!.settled()
      await testSetup!.renderOnce()
      expect(captureLines()).toEqual(["Hello world"])
    })

    it("preserves verbatim newlines and spaces when using <Text @content={{...}} />", async () => {
      class App extends Component {
        raw = "  Line 1\n    Line 2"

        <template>
          <Text @content={{this.raw}} />
        </template>
      }

      expect(await renderLines(App)).toEqual(["  Line 1", "    Line 2"])
    })
  })

  describe("@whiteSpace opt-in modes (pre, pre-wrap, pre-line)", () => {
    it("preserves leading/trailing spaces, indentation, and newlines under @whiteSpace='pre'", async () => {
      class App extends Component {
        ascii = "\n    .\n  ***\n"

        <template>
          <Text @whiteSpace="pre">{{this.ascii}}</Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["", "    .", "  ***"])
    })

    it("preserves exact leading spaces under @whiteSpace='pre-wrap'", async () => {
      class App extends Component {
        <template>
          <Text @whiteSpace="pre-wrap">  indented   text</Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["  indented   text"])
    })

    it("preserves newlines while collapsing spaces under @whiteSpace='pre-line'", async () => {
      class App extends Component {
        multi = "  Line   1  \n   Line   2  "

        <template>
          <Text @whiteSpace="pre-line">{{this.multi}}</Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["Line 1", "Line 2"])
    })

    it("reactively updates rendering when @whiteSpace changes", async () => {
      class State {
        @tracked mode: "normal" | "pre" = "normal"
      }
      const state = new State()

      class App extends Component {
        state = state
        value = "  A\n  B"

        <template>
          <Text @whiteSpace={{this.state.mode}}>{{this.value}}</Text>
        </template>
      }

      expect(await renderLines(App)).toEqual(["A B"])

      state.mode = "pre"
      await testSetup!.settled()
      await testSetup!.renderOnce()
      expect(captureLines()).toEqual(["  A", "  B"])
    })
  })
})
