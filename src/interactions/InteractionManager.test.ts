import { describe, expect, it, vi } from 'vitest'
import { InteractionManager } from './InteractionManager'
import type { Interaction } from './Interaction'

function createFakeInteraction(
  id: string,
  overrides: Partial<Interaction<string>> = {},
): Interaction<string> {
  return {
    id,
    init: vi.fn(),
    activate: vi.fn(),
    deactivate: vi.fn(),
    onInputFrame: vi.fn(),
    dispose: vi.fn(),
    ...overrides,
  }
}

describe('InteractionManager', () => {
  it('calls init exactly once on register', () => {
    const manager = new InteractionManager<string>()
    const interaction = createFakeInteraction('a')
    manager.register(interaction)
    expect(interaction.init).toHaveBeenCalledOnce()
  })

  it('throws when registering a duplicate id', () => {
    const manager = new InteractionManager<string>()
    manager.register(createFakeInteraction('a'))
    expect(() => manager.register(createFakeInteraction('a'))).toThrow()
  })

  it('starts with nothing active', () => {
    const manager = new InteractionManager<string>()
    manager.register(createFakeInteraction('a'))
    expect(manager.getState().activeId).toBeNull()
  })

  it('activate() calls activate on the target interaction and updates state', () => {
    const manager = new InteractionManager<string>()
    const a = createFakeInteraction('a')
    manager.register(a)

    manager.activate('a')

    expect(a.activate).toHaveBeenCalledOnce()
    expect(manager.getState().activeId).toBe('a')
  })

  it('switching deactivates the previous interaction and activates the next', () => {
    const manager = new InteractionManager<string>()
    const a = createFakeInteraction('a')
    const b = createFakeInteraction('b')
    manager.register(a)
    manager.register(b)

    manager.activate('a')
    manager.activate('b')

    expect(a.deactivate).toHaveBeenCalledOnce()
    expect(b.activate).toHaveBeenCalledOnce()
    expect(manager.getState().activeId).toBe('b')
  })

  it('activating the already-active interaction is a no-op', () => {
    const manager = new InteractionManager<string>()
    const a = createFakeInteraction('a')
    manager.register(a)

    manager.activate('a')
    manager.activate('a')

    expect(a.activate).toHaveBeenCalledOnce()
  })

  it('throws when activating an unknown id', () => {
    const manager = new InteractionManager<string>()
    manager.register(createFakeInteraction('a'))
    expect(() => manager.activate('nonexistent')).toThrow()
  })

  it('routes input frames only to the active interaction', () => {
    const manager = new InteractionManager<string>()
    const a = createFakeInteraction('a')
    const b = createFakeInteraction('b')
    manager.register(a)
    manager.register(b)
    manager.activate('a')

    manager.onInputFrame('frame-1')

    expect(a.onInputFrame).toHaveBeenCalledWith('frame-1')
    expect(b.onInputFrame).not.toHaveBeenCalled()
  })

  it('onInputFrame is a no-op when nothing is active', () => {
    const manager = new InteractionManager<string>()
    const a = createFakeInteraction('a')
    manager.register(a)

    expect(() => manager.onInputFrame('frame')).not.toThrow()
    expect(a.onInputFrame).not.toHaveBeenCalled()
  })

  it('isolates a failure in onInputFrame by deactivating rather than propagating', () => {
    const manager = new InteractionManager<string>()
    const broken = createFakeInteraction('broken', {
      onInputFrame: () => {
        throw new Error('boom')
      },
    })
    manager.register(broken)
    manager.activate('broken')

    expect(() => manager.onInputFrame('frame')).not.toThrow()
    expect(manager.getState().activeId).toBeNull()
    expect(manager.getState().lastError).toBeInstanceOf(Error)
  })

  it('leaves nothing active if activate() itself throws', () => {
    const manager = new InteractionManager<string>()
    const broken = createFakeInteraction('broken', {
      activate: () => {
        throw new Error('activation failed')
      },
    })
    manager.register(broken)

    manager.activate('broken')

    expect(manager.getState().activeId).toBeNull()
    expect(manager.getState().lastError).toBeInstanceOf(Error)
  })

  it('deactivateActive() is a no-op when nothing is active', () => {
    const manager = new InteractionManager<string>()
    expect(() => manager.deactivateActive()).not.toThrow()
  })

  it('unregister deactivates first if the interaction was active', () => {
    const manager = new InteractionManager<string>()
    const a = createFakeInteraction('a')
    manager.register(a)
    manager.activate('a')

    manager.unregister('a')

    expect(a.deactivate).toHaveBeenCalledOnce()
    expect(a.dispose).toHaveBeenCalledOnce()
    expect(manager.getState().activeId).toBeNull()
    expect(manager.getState().registeredIds).toHaveLength(0)
  })

  it('getInteraction returns the registered instance by id', () => {
    const manager = new InteractionManager<string>()
    const a = createFakeInteraction('a')
    manager.register(a)
    expect(manager.getInteraction('a')).toBe(a)
    expect(manager.getInteraction('missing')).toBeUndefined()
  })

  it('dispose deactivates and disposes every registered interaction', () => {
    const manager = new InteractionManager<string>()
    const a = createFakeInteraction('a')
    const b = createFakeInteraction('b')
    manager.register(a)
    manager.register(b)
    manager.activate('a')

    manager.dispose()

    expect(a.deactivate).toHaveBeenCalledOnce()
    expect(a.dispose).toHaveBeenCalledOnce()
    expect(b.dispose).toHaveBeenCalledOnce()
    expect(manager.getState().registeredIds).toHaveLength(0)
  })
})
