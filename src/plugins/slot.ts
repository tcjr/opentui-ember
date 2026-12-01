import Component from "@glimmer/component"
import { setComponentTemplate } from "@ember/component"
import { registerDestructor } from "@ember/destroyable"
import type Owner from "@ember/owner"
import { precompileTemplate } from "@ember/template-compilation"
import { tracked } from "@glimmer/tracking"
import type { ComponentLike } from "@glint/template"
import type { ComponentReturn, DirectInvokable, NamedArgs } from "@glint/template/-private/integration"
import {
  createSlotRegistry,
  SlotRegistry,
  type CliRenderer,
  type Plugin,
  type PluginContext,
  type PluginErrorEvent,
  type ResolvedSlotRenderer,
  type SlotMode,
  type SlotRegistryOptions,
} from "@opentui/core"
import { isEmberComponent, SubRootMount } from "../components/sub-root.js"
import type { EmberComponent } from "../runtime/mount.js"

export type { SlotMode }

type SlotMap = object

export type EmberSlotNode = EmberComponent | ComponentLike<any> | null | undefined | false

export type EmberPlugin<TSlots extends SlotMap, TContext extends PluginContext = PluginContext> = Plugin<
  EmberSlotNode,
  TSlots,
  TContext
>

export type EmberSlotProps<
  TSlots extends SlotMap,
  K extends keyof TSlots,
  TContext extends PluginContext = PluginContext,
> = {
  registry: SlotRegistry<EmberSlotNode, TSlots, TContext>
  name: K
  mode?: SlotMode
  pluginFailurePlaceholder?: (failure: PluginErrorEvent) => EmberSlotNode
} & TSlots[K]

export type EmberBoundSlotProps<TSlots extends SlotMap, K extends keyof TSlots> = {
  name: K
  mode?: SlotMode
} & TSlots[K]

export type EmberRegistrySlotComponent<
  TSlots extends SlotMap,
  TContext extends PluginContext = PluginContext,
> = DirectInvokable<
  <K extends keyof TSlots>(
    named: NamedArgs<EmberSlotProps<TSlots, K, TContext>>,
  ) => ComponentReturn<{ default: [] }, null>
>

export type EmberSlotComponent<TSlots extends SlotMap> = DirectInvokable<
  <K extends keyof TSlots>(named: NamedArgs<EmberBoundSlotProps<TSlots, K>>) => ComponentReturn<{ default: [] }, null>
>

export interface EmberSlotOptions {
  pluginFailurePlaceholder?: (failure: PluginErrorEvent) => EmberSlotNode
}

export function createEmberSlotRegistry<TSlots extends SlotMap, TContext extends PluginContext = PluginContext>(
  renderer: CliRenderer,
  context: TContext,
  options: SlotRegistryOptions = {},
): SlotRegistry<EmberSlotNode, TSlots, TContext> {
  // Ember slots intentionally use one registry key per renderer instance.
  // Use createSlotRegistry from @opentui/core with a custom key for independent registries.
  return createSlotRegistry<EmberSlotNode, TSlots, TContext>(renderer, "ember:slot-registry", context, options)
}

interface PreparedSlotEntry {
  id: string
  entry: ResolvedSlotRenderer<EmberSlotNode, any, any>
  component: EmberComponent | null
  failure: PluginErrorEvent | null
  slotProps: Record<string, unknown>
}

interface SlotEntryViewArgs {
  registry: SlotRegistry<EmberSlotNode, any, any>
  prepared: PreparedSlotEntry
  slotName: string
  pluginFailurePlaceholder?: (failure: PluginErrorEvent) => EmberSlotNode
  onRenderFailure?: () => void
}

const slotEntryTemplate = precompileTemplate(
  `{{#if this.resolvedComponent}}
  <SubRootMount
    @component={{this.resolvedComponent}}
    @args={{this.mountArgs}}
    @onError={{this.handleMountError}}
  />
{{/if}}`,
  {
    strictMode: true,
    scope: () => ({ SubRootMount }),
  },
)

function resolveFailurePlaceholder(
  registry: SlotRegistry<EmberSlotNode, any, any>,
  slotName: string,
  failure: PluginErrorEvent,
  placeholderFn?: (failure: PluginErrorEvent) => EmberSlotNode,
): EmberComponent | null {
  if (!placeholderFn) {
    return null
  }
  try {
    const output = placeholderFn(failure)
    if (output === null || output === undefined || output === false) {
      return null
    }
    if (!isEmberComponent(output)) {
      throw new Error(`Plugin "${failure.pluginId}" placeholder must return an Ember component or null`)
    }
    return output
  } catch (error) {
    registry.reportPluginError({
      pluginId: failure.pluginId,
      slot: failure.slot ?? slotName,
      phase: "error_placeholder",
      source: "ember",
      error,
    })
    return null
  }
}

class SlotEntryView extends Component<{ Args: SlotEntryViewArgs }> {
  @tracked private mountFailure: PluginErrorEvent | null = null
  private lastPrepared: PreparedSlotEntry | null = null

  public handleMountError = (error: Error): void => {
    const prepared = this.args.prepared
    const failure = this.args.registry.reportPluginError({
      pluginId: prepared.id,
      slot: this.args.slotName,
      phase: "render",
      source: "ember",
      error,
    })
    this.mountFailure = failure
    if (!this.args.pluginFailurePlaceholder) {
      this.args.onRenderFailure?.()
    }
  }

  public get mountArgs(): Record<string, unknown> {
    if (this.mountFailure) {
      return { failure: this.mountFailure }
    }
    if (this.args.prepared.failure) {
      return { failure: this.args.prepared.failure }
    }
    return this.args.prepared.slotProps
  }

  public get resolvedComponent(): EmberComponent | null {
    const prepared = this.args.prepared
    if (this.lastPrepared !== prepared) {
      this.lastPrepared = prepared
      if (this.mountFailure !== null) {
        this.mountFailure = null
      }
    }

    if (this.mountFailure) {
      return resolveFailurePlaceholder(
        this.args.registry,
        this.args.slotName,
        this.mountFailure,
        this.args.pluginFailurePlaceholder,
      )
    }

    return prepared.component
  }

  static {
    setComponentTemplate(slotEntryTemplate, this)
  }
}

const RESERVED_SLOT_ARGS = new Set(["registry", "name", "mode", "pluginFailurePlaceholder", "props"])

const slotTemplate = precompileTemplate(
  `{{#if this.isEmpty}}
  {{yield}}
{{else if this.isSingleWinner}}
  {{#if this.singleWinnerPrepared}}
    <SlotEntryView
      @registry={{@registry}}
      @prepared={{this.singleWinnerPrepared}}
      @slotName={{this.slotName}}
      @pluginFailurePlaceholder={{@pluginFailurePlaceholder}}
      @onRenderFailure={{this.handleSingleWinnerFailure}}
    />
  {{else}}
    {{yield}}
  {{/if}}
{{else if this.isReplace}}
  {{#if this.replaceHasOutput}}
    {{#each this.preparedEntries key="id" as |prepared|}}
      <SlotEntryView
        @registry={{@registry}}
        @prepared={{prepared}}
        @slotName={{this.slotName}}
        @pluginFailurePlaceholder={{@pluginFailurePlaceholder}}
      />
    {{/each}}
  {{else}}
    {{yield}}
  {{/if}}
{{else}}
  {{yield}}
  {{#each this.preparedEntries key="id" as |prepared|}}
    <SlotEntryView
      @registry={{@registry}}
      @prepared={{prepared}}
      @slotName={{this.slotName}}
      @pluginFailurePlaceholder={{@pluginFailurePlaceholder}}
    />
  {{/each}}
{{/if}}`,
  {
    strictMode: true,
    scope: () => ({ SlotEntryView }),
  },
)

function shallowPropsEqual(a: Record<PropertyKey, unknown> | null, b: Record<PropertyKey, unknown>): boolean {
  if (a === b) return true
  if (!a) return false
  const keysA = Reflect.ownKeys(a)
  const keysB = Reflect.ownKeys(b)
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key])) {
      return false
    }
  }
  return true
}

class SlotImpl<
  TSlots extends SlotMap,
  TContext extends PluginContext = PluginContext,
  K extends keyof TSlots = keyof TSlots,
> extends Component<{
  Element: null
  Args: EmberSlotProps<TSlots, K, TContext> & { props?: TSlots[K] }
  Blocks: { default: [] }
}> {
  @tracked private version = 0
  @tracked private singleWinnerFailedFor: {
    version: number
    slotName: string
    registry: SlotRegistry<EmberSlotNode, TSlots, TContext>
  } | null = null
  private previousEntries: Array<ResolvedSlotRenderer<EmberSlotNode, TSlots[K], TContext>> = []
  private cachedPreparedSignature = ""
  private cachedSlotProps: Record<PropertyKey, unknown> | null = null
  private cachedPrepared: PreparedSlotEntry[] = []
  private subscribedRegistry: SlotRegistry<EmberSlotNode, TSlots, TContext> | null = null
  private unsubscribeFn: (() => void) | null = null
  private disposed = false

  constructor(owner: Owner, args: EmberSlotProps<TSlots, K, TContext> & { props?: TSlots[K] }) {
    super(owner, args)
    this.ensureSubscription(args.registry)
    registerDestructor(this, () => {
      this.disposed = true
      this.unsubscribeFn?.()
      this.unsubscribeFn = null
      this.subscribedRegistry = null
    })
  }

  private ensureSubscription(registry: SlotRegistry<EmberSlotNode, TSlots, TContext>): void {
    if (this.subscribedRegistry === registry) {
      return
    }
    this.unsubscribeFn?.()
    this.subscribedRegistry = registry
    this.previousEntries = []
    this.unsubscribeFn = registry.subscribe(() => {
      if (this.disposed) return
      this.version += 1
    })
  }

  public handleSingleWinnerFailure = (): void => {
    this.singleWinnerFailedFor = {
      version: this.version,
      slotName: this.slotName,
      registry: this.args.registry,
    }
  }

  public get slotName(): string {
    return String(this.args.name)
  }

  public get slotProps(): Record<PropertyKey, unknown> {
    const result: Record<PropertyKey, unknown> = {}
    const extraProps = (this.args as { props?: Record<PropertyKey, unknown> }).props
    if (extraProps && typeof extraProps === "object") {
      for (const key of Reflect.ownKeys(extraProps)) {
        result[key] = extraProps[key]
      }
    }
    const rawArgs = this.args as Record<PropertyKey, unknown>
    for (const key of Reflect.ownKeys(rawArgs)) {
      if (typeof key !== "string" || !RESERVED_SLOT_ARGS.has(key)) {
        result[key] = rawArgs[key]
      }
    }
    return result
  }

  public get entries(): Array<ResolvedSlotRenderer<EmberSlotNode, TSlots[K], TContext>> {
    void this.version
    this.ensureSubscription(this.args.registry)
    const resolvedEntries = this.args.registry.resolveEntries(this.args.name)

    if (resolvedEntries.length === 0) {
      if (this.previousEntries.length === 0) return this.previousEntries
      this.previousEntries = []
      return this.previousEntries
    }

    const previousById = new Map(this.previousEntries.map((entry) => [entry.id, entry]))
    const nextEntries = resolvedEntries.map((entry) => {
      const previous = previousById.get(entry.id)
      if (previous && previous.renderer === entry.renderer) {
        return previous
      }
      return entry
    })

    const unchanged =
      nextEntries.length === this.previousEntries.length &&
      nextEntries.every((entry, idx) => entry === this.previousEntries[idx])
    if (unchanged) {
      return this.previousEntries
    }

    this.previousEntries = nextEntries
    return nextEntries
  }

  private evaluateEntry(
    entry: ResolvedSlotRenderer<EmberSlotNode, TSlots[K], TContext>,
    slotProps: Record<PropertyKey, unknown>,
  ): PreparedSlotEntry {
    try {
      const output = entry.renderer(this.args.registry.context, slotProps as TSlots[K])
      if (output === null || output === undefined || output === false) {
        return { id: entry.id, entry, component: null, failure: null, slotProps: slotProps as Record<string, unknown> }
      }
      if (!isEmberComponent(output)) {
        throw new Error(`Plugin "${entry.id}" slot "${this.slotName}" must return an Ember component or null`)
      }
      return { id: entry.id, entry, component: output, failure: null, slotProps: slotProps as Record<string, unknown> }
    } catch (error) {
      const failure = this.args.registry.reportPluginError({
        pluginId: entry.id,
        slot: this.slotName,
        phase: "render",
        source: "ember",
        error,
      })
      const placeholder = resolveFailurePlaceholder(
        this.args.registry,
        this.slotName,
        failure,
        this.args.pluginFailurePlaceholder,
      )
      return {
        id: entry.id,
        entry,
        component: placeholder,
        failure,
        slotProps: slotProps as Record<string, unknown>,
      }
    }
  }

  public get preparedEntries(): PreparedSlotEntry[] {
    const mode = this.args.mode ?? "append"
    const entries = this.entries
    const slotProps = this.slotProps
    const entrySig = entries.map((e) => e.id).join(",")
    const signature = `${this.version}:${this.slotName}:${mode}:${entrySig}`

    if (signature === this.cachedPreparedSignature && shallowPropsEqual(this.cachedSlotProps, slotProps)) {
      return this.cachedPrepared
    }

    const targets = mode === "single_winner" && entries.length > 0 ? [entries[0]!] : entries
    const prepared = targets.map((entry) => this.evaluateEntry(entry, slotProps))
    this.cachedPreparedSignature = signature
    this.cachedSlotProps = slotProps
    this.cachedPrepared = prepared
    return prepared
  }

  public get isEmpty(): boolean {
    return this.entries.length === 0
  }

  public get isSingleWinner(): boolean {
    return (this.args.mode ?? "append") === "single_winner"
  }

  public get isReplace(): boolean {
    return (this.args.mode ?? "append") === "replace"
  }

  public get singleWinnerPrepared(): PreparedSlotEntry | null {
    const failed = this.singleWinnerFailedFor
    if (
      failed &&
      failed.version === this.version &&
      failed.slotName === this.slotName &&
      failed.registry === this.args.registry
    ) {
      return null
    }
    const winner = this.preparedEntries[0]
    if (!winner || !winner.component) {
      return null
    }
    return winner
  }

  public get replaceHasOutput(): boolean {
    return this.preparedEntries.some((item) => item.component !== null)
  }

  static {
    setComponentTemplate(slotTemplate, this)
  }
}

export const Slot = SlotImpl as unknown as DirectInvokable<
  <TSlots extends SlotMap, TContext extends PluginContext, K extends keyof TSlots>(
    named: NamedArgs<EmberSlotProps<TSlots, K, TContext>>,
  ) => ComponentReturn<{ default: [] }, null>
>

const boundSlotTemplate = precompileTemplate(
  `<Slot
  @registry={{this.boundRegistry}}
  @pluginFailurePlaceholder={{this.boundPlaceholder}}
  @name={{@name}}
  @mode={{@mode}}
  @props={{this.forwardedProps}}
>{{yield}}</Slot>`,
  {
    strictMode: true,
    scope: () => ({ Slot: SlotImpl }),
  },
)

export function createSlot<TSlots extends SlotMap, TContext extends PluginContext = PluginContext>(
  registry: SlotRegistry<EmberSlotNode, TSlots, TContext>,
  options: EmberSlotOptions = {},
): EmberSlotComponent<TSlots> {
  class BoundSlot extends Component<{
    Element: null
    Args: EmberBoundSlotProps<TSlots, keyof TSlots>
    Blocks: { default: [] }
  }> {
    public readonly boundRegistry = registry
    public readonly boundPlaceholder = options.pluginFailurePlaceholder

    public get forwardedProps(): Record<PropertyKey, unknown> {
      const forwarded: Record<PropertyKey, unknown> = {}
      const rawArgs = this.args as Record<PropertyKey, unknown>
      for (const key of Reflect.ownKeys(rawArgs)) {
        if (key !== "name" && key !== "mode") {
          forwarded[key] = rawArgs[key]
        }
      }
      return forwarded
    }

    static {
      setComponentTemplate(boundSlotTemplate, this)
    }
  }

  return BoundSlot as unknown as EmberSlotComponent<TSlots>
}
