/// <reference types="ember-source/types" />
import { associateDestroyableChild, registerDestructor } from "@ember/destroyable"
import type Owner from "@ember/owner"
import {
  type Factory,
  type FactoryManager,
  type FullName,
  getOwner,
  type RegisterOptions,
  setOwner,
} from "@ember/owner"
import type { CliRenderer, RenderContext } from "@opentui/core"
import type { OpenTUIDocument } from "../dom/document.js"
import { TimelineService } from "./timeline-service.js"

interface RegistrationEntry {
  factory: unknown
  instantiate: boolean
  singleton: boolean
}

function isFactoryLike(value: unknown): value is Factory<object> {
  return typeof value === "object" && value !== null && typeof (value as Factory<object>).create === "function"
}

export class RendererService {
  public readonly renderer: CliRenderer
  public readonly renderContext: RenderContext
  public readonly document?: OpenTUIDocument

  constructor(renderer: CliRenderer, renderContext: RenderContext = renderer, document?: OpenTUIDocument) {
    this.renderer = renderer
    this.renderContext = renderContext
    this.document = document
  }
}

export class OpenTUIOwner implements Owner {
  public readonly renderer: CliRenderer
  public readonly renderContext: RenderContext
  public readonly document?: OpenTUIDocument
  public isDestroying = false
  public isDestroyed = false

  private readonly registrations = new Map<string, RegistrationEntry>()
  private readonly singletons = new Map<string, unknown>()
  private readonly factories = new Map<string, FactoryManager<object>>()

  constructor(renderer: CliRenderer, renderContext: RenderContext = renderer, document?: OpenTUIDocument) {
    this.renderer = renderer
    this.renderContext = renderContext
    this.document = document

    const rendererService = new RendererService(renderer, renderContext, document)
    this.register("service:opentui-renderer" as FullName, rendererService as unknown as object, {
      instantiate: false,
      singleton: true,
    })
    this.register("service:opentui-timeline" as FullName, TimelineService)

    registerDestructor(this, () => {
      this.isDestroying = true
      this.singletons.clear()
      this.factories.clear()
      this.isDestroyed = true
    })
  }

  public register(fullName: FullName, factory: Factory<object> | object, options: RegisterOptions = {}): void {
    this.registrations.set(fullName, {
      factory,
      instantiate: options.instantiate !== false,
      singleton: options.singleton !== false,
    })
    this.singletons.delete(fullName)
    this.factories.delete(fullName)
  }

  public hasRegistration(fullName: FullName): boolean {
    return this.registrations.has(fullName)
  }

  public factoryFor<Type extends string, Name extends string>(fullName: FullName<Type, Name>): any {
    const existing = this.factories.get(fullName)
    if (existing) {
      return existing
    }

    const entry = this.registrations.get(fullName)
    if (!entry) {
      return undefined
    }

    const manager: FactoryManager<object> = {
      class: entry.factory as Factory<object>,
      create: (initialValues?: Record<string, unknown>) => this.instantiateEntry(entry, initialValues),
    }

    this.factories.set(fullName, manager)
    return manager
  }

  public lookup(fullName: FullName): any {
    const entry = this.registrations.get(fullName)
    if (!entry) {
      return undefined
    }

    if (entry.singleton && this.singletons.has(fullName)) {
      return this.singletons.get(fullName)
    }

    const instance = this.instantiateEntry(entry)
    if (entry.singleton) {
      this.singletons.set(fullName, instance)
    }
    return instance
  }

  private instantiateEntry(entry: RegistrationEntry, initialValues?: Record<string, unknown>): object {
    if (!entry.instantiate) {
      return entry.factory as object
    }

    let instance: object
    if (isFactoryLike(entry.factory)) {
      instance = entry.factory.create(initialValues)
    } else if (typeof entry.factory === "function") {
      const Ctor = entry.factory as new (values?: Record<string, unknown>) => object
      instance = new Ctor(initialValues)
    } else {
      instance = entry.factory as object
    }

    if (typeof instance === "object" && instance !== null) {
      setOwner(instance, this)
      associateDestroyableChild(this, instance)
    }

    return instance
  }
}

export function getRenderer(target: object): CliRenderer | undefined {
  if (target instanceof OpenTUIOwner) {
    return target.renderer
  }
  if (target instanceof RendererService) {
    return target.renderer
  }
  const owner = getOwner(target)
  if (!owner) {
    return undefined
  }
  if (owner instanceof OpenTUIOwner) {
    return owner.renderer
  }
  const service = owner.lookup("service:opentui-renderer" as FullName) as RendererService | undefined
  return service?.renderer
}

export function getRenderContext(target: object): RenderContext | undefined {
  if (target instanceof OpenTUIOwner) {
    return target.renderContext
  }
  if (target instanceof RendererService) {
    return target.renderContext
  }
  const owner = getOwner(target)
  if (!owner) {
    return undefined
  }
  if (owner instanceof OpenTUIOwner) {
    return owner.renderContext
  }
  const service = owner.lookup("service:opentui-renderer" as FullName) as RendererService | undefined
  return service?.renderContext ?? service?.renderer
}

export function getDocument(target: object): OpenTUIDocument | undefined {
  if (target instanceof OpenTUIOwner) {
    return target.document
  }
  if (target instanceof RendererService) {
    return target.document
  }
  const owner = getOwner(target)
  if (!owner) {
    return undefined
  }
  if (owner instanceof OpenTUIOwner) {
    return owner.document
  }
  const service = owner.lookup("service:opentui-renderer" as FullName) as RendererService | undefined
  return service?.document
}
