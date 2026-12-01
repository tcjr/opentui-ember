// Aggregates all .test.gts and .test.gjs parity suites for Bun's `bun test` runner
// (Bun natively only discovers .test.{js,jsx,ts,tsx,mjs,cjs}, while Node 26 discovers
// *.test.{ts,gts,gjs} directly and skips this file).
import "./box.test.gts"
import "./control-flow.test.gts"
import "./destroy-crash.test.gts"
import "./dynamic-portal.test.gts"
import "./error-boundary.test.gts"
import "./events.test.gts"
import "./layout.test.gts"
import "./native-editors.test.gts"
import "./reactivity.test.gjs"
import "./scrollback-writer.test.gts"
import "./slot-tree.test.gts"
import "./slot.test.gts"
import "./use-timeline.test.gts"
