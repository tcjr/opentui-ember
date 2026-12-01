// An Ember slot over core's hierarchical slot tree (`SlotTree`). The registry-based `Slot` in `slot.ts` is separate.
import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import { registerDestructor } from "@ember/destroyable"
import type Owner from "@ember/owner"
import { type FullName, getOwner } from "@ember/owner"
import { precompileTemplate } from "@ember/template-compilation"
import { tracked } from "@glimmer/tracking"
import { untrack } from "@glimmer/validator"
import type { ComponentLike } from "@glint/template"
import type { ComponentReturn, DirectInvokable, NamedArgs } from "@glint/template/-private/integration"
import {
  isRenderable,
  isTextNodeRenderable,
  type ResolvedSlotClaim,
  type SlotPlaced,
  type SlotTree,
  type SlotTreeErrorEvent,
} from "@opentui/core"
import { isEmberComponent, SubRootMount } from "../components/sub-root.js"
import type { OpenTUIComment } from "../dom/comment.js"
import type { OpenTUIDocument } from "../dom/document.js"
import type { OpenTUINode } from "../dom/node.js"
import type { EmberComponent } from "../runtime/mount.js"
import * as ownerRuntime from "../runtime/owner.js"
import type { OpenTUIOwner } from "../runtime/owner.js"

export type EmberTreeSlotNode = EmberComponent | ComponentLike<any> | null | undefined | boolean

type Tree = SlotTree<EmberTreeSlotNode, any>
type Entry = ResolvedSlotClaim<EmberTreeSlotNode, any>

/** A slot map whose inputs are objects, so a claim's input reads the slot's current one. */
type TreeSlots<TSlots> = { [Path in keyof TSlots]: object }

/** `input` is required exactly when the path's input type has a required field. */
type InputProp<T> = {} extends T ? { input?: T } : { input: T }

export type TreeSlotProps<TSlots extends TreeSlots<TSlots>, Path extends keyof TSlots> = {
  path: Path
} & InputProp<TSlots[Path]>

export interface TreeSlotOptions<TSlots extends TreeSlots<TSlots> = any> {
  /** Renders in place of a claim that failed. */
  placeholder?: (failure: SlotTreeErrorEvent<EmberTreeSlotNode, TSlots>) => EmberTreeSlotNode
}

export type EmberTreeSlotComponent<TSlots extends TreeSlots<TSlots>> = DirectInvokable<
  <Path extends keyof TSlots>(named: NamedArgs<TreeSlotProps<TSlots, Path>>) => ComponentReturn<{ default: [] }, null>
>

const SLOT_PARENT_SERVICE = "opentui:slot-parent" as FullName

interface SlotParentInfo {
  tree: Tree
  path: string
}

const bodyStartAnchors = new WeakMap<OpenTUIComment, { tree: Tree; path: string; endAnchor: OpenTUIComment }>()
const bodyEndAnchors = new WeakMap<OpenTUIComment, OpenTUIComment>()

function findEnclosingSlotParent(anchor: OpenTUIComment | null, targetTree: Tree): string | undefined {
  let cursor: OpenTUINode | null = anchor
  while (cursor) {
    let sibling = cursor.previousSibling
    const closedStarts = new Set<OpenTUIComment>()
    while (sibling) {
      if (sibling.nodeType === 8) {
        const comment = sibling as OpenTUIComment
        const matchingStart = bodyEndAnchors.get(comment)
        if (matchingStart) {
          closedStarts.add(matchingStart)
        } else if (!closedStarts.has(comment)) {
          const info = bodyStartAnchors.get(comment)
          if (info && info.tree === targetTree) {
            return info.path
          }
        }
      }
      sibling = sibling.previousSibling
    }
    cursor = cursor.parentNode
  }
  return undefined
}

const claimKeys = new WeakMap<Entry, string>()
let nextClaimKey = 0
function getClaimKey(entry: Entry): string {
  let key = claimKeys.get(entry)
  if (key === undefined) {
    key = `claim-${nextClaimKey++}`
    claimKeys.set(entry, key)
  }
  return key
}

interface KeyedClaim {
  id: string
  entry: Entry
}

interface TreeClaimViewArgs {
  tree: Tree
  entry: Entry
  path: string
  input: object
  options: TreeSlotOptions
}

const treeClaimTemplate = precompileTemplate(
  `{{#if this.resolvedComponent}}
  <SubRootMount
    @component={{this.resolvedComponent}}
    @args={{this.mountArgs}}
    @configureOwner={{this.configureOwner}}
    @onError={{this.handleMountError}}
    @shouldMount={{this.shouldMount}}
    @deferMount={{this.isDegraded}}
  />
{{/if}}`,
  {
    strictMode: true,
    scope: () => ({ SubRootMount }),
  },
)

function validateClaimOutput(output: unknown): EmberComponent | null {
  if (output === null || output === undefined || typeof output === "boolean") {
    return null
  }
  if (typeof output === "string" || typeof output === "number") {
    const text = Array.from(String(output))
    const quote = text.length > 40 ? `${text.slice(0, 40).join("")}…` : text.join("")
    throw new Error(`A slot claim rendered bare text "${quote}"; wrap it in <Text>`)
  }
  if (isTextNodeRenderable(output)) {
    throw new Error("A slot claim rendered a text node outside <Text>; wrap it in <Text>")
  }
  if (isRenderable(output)) {
    throw new Error(`A slot claim rendered raw renderable ${String(output)}; return an Ember component`)
  }
  if (!isEmberComponent(output)) {
    throw new Error(`A slot claim rendered ${String(output)}, which is not a component`)
  }
  return output
}

class TreeClaimView extends Component<{ Args: TreeClaimViewArgs }> {
  @tracked private failed: { placeholder: EmberComponent | null; failure: SlotTreeErrorEvent } | null = null
  private syncFailed: { entry: Entry; placeholder: EmberComponent | null; failure: SlotTreeErrorEvent } | null = null
  private cachedRender: { entry: Entry; component: EmberComponent | null } | null = null
  private lastEntry: Entry | null = null

  public configureOwner = (subOwner: OpenTUIOwner): void => {
    subOwner.register(SLOT_PARENT_SERVICE, { tree: this.args.tree, path: this.args.path } satisfies SlotParentInfo, {
      instantiate: false,
      singleton: true,
    })
  }

  public get isDegraded(): boolean {
    return this.args.entry.target !== this.args.path
  }

  public shouldMount = (): boolean => {
    if (this.isDestroyed || this.isDestroying) {
      return false
    }
    const placed = this.args.tree.placed(this.args.path)
    return (
      placed.replace === this.args.entry ||
      placed.before.includes(this.args.entry) ||
      placed.prepend.includes(this.args.entry) ||
      placed.append.includes(this.args.entry) ||
      placed.after.includes(this.args.entry)
    )
  }

  private createFailurePlaceholder(error: unknown): {
    placeholder: EmberComponent | null
    failure: SlotTreeErrorEvent
  } {
    const failure = this.args.tree.reportError(this.args.entry, this.args.path, error)
    let placeholder: EmberComponent | null = null
    if (this.args.options.placeholder) {
      try {
        const raw = this.args.options.placeholder(failure)
        placeholder = validateClaimOutput(raw)
      } catch (placeholderError) {
        this.args.tree.reportError(this.args.entry, this.args.path, placeholderError, "placeholder")
      }
    }
    return { placeholder, failure }
  }

  public handleMountError = (error: Error): void => {
    this.failed = this.createFailurePlaceholder(error)
  }

  public get mountArgs(): Record<string, unknown> {
    if (this.failed) {
      return { failure: this.failed.failure }
    }
    if (this.syncFailed && this.syncFailed.entry === this.args.entry) {
      return { failure: this.syncFailed.failure }
    }
    const input = this.args.input
    return { ...input, input }
  }

  public get resolvedComponent(): EmberComponent | null {
    const entry = this.args.entry
    if (this.lastEntry !== entry) {
      this.lastEntry = entry
      this.cachedRender = null
      this.syncFailed = null
      if (this.failed !== null) {
        this.failed = null
      }
    }

    if (this.failed) {
      return this.failed.placeholder
    }

    if (this.syncFailed && this.syncFailed.entry === entry) {
      return this.syncFailed.placeholder
    }

    if (this.cachedRender && this.cachedRender.entry === entry) {
      return this.cachedRender.component
    }

    try {
      const component = untrack(() => {
        const raw = entry.claim.render(this.args.input)
        return validateClaimOutput(raw)
      })
      this.cachedRender = { entry, component }
      return component
    } catch (error) {
      const result = untrack(() => this.createFailurePlaceholder(error))
      this.syncFailed = { entry, placeholder: result.placeholder, failure: result.failure }
      return result.placeholder
    }
  }

  static {
    setComponentTemplate(treeClaimTemplate, this)
  }
}

function samePlaced(a: SlotPlaced<Entry>, b: SlotPlaced<Entry>): boolean {
  const same = (x: readonly Entry[], y: readonly Entry[]) =>
    x.length === y.length && x.every((item, i) => item === y[i])
  return (
    a.replace === b.replace &&
    same(a.before, b.before) &&
    same(a.prepend, b.prepend) &&
    same(a.append, b.append) &&
    same(a.after, b.after)
  )
}

interface MountedTreeSlotArgs {
  tree: Tree
  path: string
  input?: object
  options: TreeSlotOptions
}

const mountedTreeSlotTemplate = precompileTemplate(
  `{{this.mountAnchor}}{{this.ensureMounted}}{{#each this.beforeItems key="id" as |item|}}<TreeClaimView @tree={{@tree}} @entry={{item.entry}} @path={{@path}} @input={{this.currentInput}} @options={{@options}} />{{/each}}{{this.bodyStartAnchor}}{{#if this.replaceItem}}<TreeClaimView @tree={{@tree}} @entry={{this.replaceItem.entry}} @path={{@path}} @input={{this.currentInput}} @options={{@options}} />{{else}}{{#each this.prependItems key="id" as |item|}}<TreeClaimView @tree={{@tree}} @entry={{item.entry}} @path={{@path}} @input={{this.currentInput}} @options={{@options}} />{{/each}}{{yield}}{{#each this.appendItems key="id" as |item|}}<TreeClaimView @tree={{@tree}} @entry={{item.entry}} @path={{@path}} @input={{this.currentInput}} @options={{@options}} />{{/each}}{{/if}}{{this.bodyEndAnchor}}{{#each this.afterItems key="id" as |item|}}<TreeClaimView @tree={{@tree}} @entry={{item.entry}} @path={{@path}} @input={{this.currentInput}} @options={{@options}} />{{/each}}`,
  {
    strictMode: true,
    scope: () => ({ TreeClaimView }),
  },
)

class MountedTreeSlot extends Component<{ Args: MountedTreeSlotArgs }> {
  @tracked private version = 0
  private _mountAnchor: OpenTUIComment | null = null
  private _bodyStartAnchor: OpenTUIComment | null = null
  private _bodyEndAnchor: OpenTUIComment | null = null
  private releaseMount: (() => void) | null = null
  private unsubscribeTree: (() => void) | null = null
  private mapping = 0
  private missed = false
  private lastPlaced: SlotPlaced<Entry> | null = null
  private disposed = false

  constructor(owner: Owner, args: MountedTreeSlotArgs) {
    super(owner, args)

    this.unsubscribeTree = args.tree.subscribe(() => {
      if (this.disposed) return
      if (this.mapping > 0) {
        this.missed = true
      } else {
        this.version += 1
      }
    })

    registerDestructor(this, () => {
      this.disposed = true
      this.unsubscribeTree?.()
      this.unsubscribeTree = null
      this.releaseMount?.()
      this.releaseMount = null
      if (this._bodyStartAnchor) {
        bodyStartAnchors.delete(this._bodyStartAnchor)
      }
      if (this._bodyEndAnchor) {
        bodyEndAnchors.delete(this._bodyEndAnchor)
      }
    })
  }

  private getDoc(): OpenTUIDocument {
    const getDocument = (ownerRuntime as { getDocument?: (target: object) => OpenTUIDocument | undefined }).getDocument
    const doc =
      getDocument?.(this) ??
      this._mountAnchor?.ownerDocument ??
      this._bodyStartAnchor?.ownerDocument ??
      this._bodyEndAnchor?.ownerDocument ??
      (globalThis as unknown as { document?: OpenTUIDocument }).document
    if (!doc || typeof doc.createComment !== "function") {
      throw new Error("[OpenTUI/Ember] OpenTUIDocument is required for TreeSlot")
    }
    return doc
  }

  public get mountAnchor(): OpenTUIComment {
    if (!this._mountAnchor) {
      this._mountAnchor = this.getDoc().createComment("opentui-tree-slot-mount")
    }
    return this._mountAnchor
  }

  public get bodyStartAnchor(): OpenTUIComment {
    if (!this._bodyStartAnchor) {
      const doc = this._mountAnchor?.ownerDocument ?? this.getDoc()
      this._bodyStartAnchor = doc.createComment("opentui-tree-slot-body-start")
      const end = this.bodyEndAnchor
      bodyStartAnchors.set(this._bodyStartAnchor, {
        tree: this.args.tree,
        path: this.args.path,
        endAnchor: end,
      })
    }
    return this._bodyStartAnchor
  }

  public get bodyEndAnchor(): OpenTUIComment {
    if (!this._bodyEndAnchor) {
      const doc = this._mountAnchor?.ownerDocument ?? this.getDoc()
      this._bodyEndAnchor = doc.createComment("opentui-tree-slot-body-end")
      if (this._bodyStartAnchor) {
        bodyEndAnchors.set(this._bodyEndAnchor, this._bodyStartAnchor)
      }
    } else if (this._bodyStartAnchor && !bodyEndAnchors.has(this._bodyEndAnchor)) {
      bodyEndAnchors.set(this._bodyEndAnchor, this._bodyStartAnchor)
    }
    return this._bodyEndAnchor
  }

  public get ensureMounted(): null {
    if (!this.releaseMount) {
      const owner = getOwner(this)
      const ownerParent = owner?.lookup(SLOT_PARENT_SERVICE) as SlotParentInfo | undefined
      const domParentPath = findEnclosingSlotParent(this._mountAnchor, this.args.tree)
      const within =
        domParentPath ?? (ownerParent && ownerParent.tree === this.args.tree ? ownerParent.path : undefined)

      this.mapping += 1
      try {
        this.releaseMount = this.args.tree.mount(this.args.path, { within })
      } finally {
        this.mapping -= 1
      }
      if (this.missed) {
        this.missed = false
      }
    }
    return null
  }

  public get currentInput(): object {
    return this.args.input ?? {}
  }

  private get currentPlaced(): SlotPlaced<Entry> {
    void this.version
    this.mapping += 1
    try {
      const next = this.args.tree.placed(this.args.path)
      if (this.lastPlaced && samePlaced(this.lastPlaced, next)) {
        return this.lastPlaced
      }
      this.lastPlaced = next
      return next
    } finally {
      this.mapping -= 1
      if (this.mapping === 0 && this.missed) {
        this.missed = false
        queueMicrotask(() => {
          if (!this.disposed) {
            this.version += 1
          }
        })
      }
    }
  }

  private toKeyed(entries: readonly Entry[]): KeyedClaim[] {
    return entries.map((entry) => ({ id: getClaimKey(entry), entry }))
  }

  public get beforeItems(): KeyedClaim[] {
    return this.toKeyed(this.currentPlaced.before)
  }

  public get prependItems(): KeyedClaim[] {
    return this.toKeyed(this.currentPlaced.prepend)
  }

  public get appendItems(): KeyedClaim[] {
    return this.toKeyed(this.currentPlaced.append)
  }

  public get afterItems(): KeyedClaim[] {
    return this.toKeyed(this.currentPlaced.after)
  }

  public get replaceItem(): KeyedClaim | null {
    const replace = this.currentPlaced.replace
    return replace ? { id: getClaimKey(replace), entry: replace } : null
  }

  static {
    setComponentTemplate(mountedTreeSlotTemplate, this)
  }
}

const treeSlotTemplate = precompileTemplate(
  `{{#each this.pathKeyList key="@identity" as |currentPath|}}<MountedTreeSlot @tree={{this.tree}} @path={{currentPath}} @input={{@input}} @options={{this.slotOptions}}>{{yield}}</MountedTreeSlot>{{/each}}`,
  {
    strictMode: true,
    scope: () => ({ MountedTreeSlot }),
  },
)

/**
 * A `<Slot @path=... @input=...>` component for `tree`. It renders `before`, then the `replace` claim or `prepend`,
 * the children and `append`, then `after`. Each claim mounts once in its own isolated error boundary and reads the
 * slot's current input.
 */
export function createTreeSlot<TSlots extends TreeSlots<TSlots>>(
  tree: SlotTree<EmberTreeSlotNode, TSlots>,
  options: TreeSlotOptions<TSlots> = {},
): EmberTreeSlotComponent<TSlots> {
  class BoundTreeSlot extends Component<{
    Element: null
    Args: TreeSlotProps<TSlots, keyof TSlots>
    Blocks: { default: [] }
  }> {
    public readonly tree = tree as unknown as Tree
    public readonly slotOptions = options as unknown as TreeSlotOptions

    public get pathKeyList(): string[] {
      const path = String(this.args.path ?? "")
      return path ? [path] : []
    }

    static {
      setComponentTemplate(treeSlotTemplate, this)
    }
  }

  return BoundTreeSlot as unknown as EmberTreeSlotComponent<TSlots>
}
