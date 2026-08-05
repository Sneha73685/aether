import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { InteractionKeyboardSwitcher } from './InteractionKeyboardSwitcher'
import { InteractionManagerContext } from './InteractionManagerContext'
import { InteractionManager } from '../InteractionManager'
import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'

function createFakeInteraction(id: string): Interaction<HandFrame> {
  return {
    id,
    init: vi.fn(),
    activate: vi.fn(),
    deactivate: vi.fn(),
    onInputFrame: vi.fn(),
    dispose: vi.fn(),
  }
}

const KEYMAP = { '1': 'attract', '2': 'repel', '3': 'vortex' }

function renderSwitcher(manager: InteractionManager<HandFrame>) {
  return render(
    <InteractionManagerContext.Provider value={manager}>
      <InteractionKeyboardSwitcher keymap={KEYMAP} />
    </InteractionManagerContext.Provider>,
  )
}

describe('InteractionKeyboardSwitcher', () => {
  it('activates the mapped interaction when its key is pressed', () => {
    const manager = new InteractionManager<HandFrame>()
    manager.register(createFakeInteraction('attract'))
    manager.register(createFakeInteraction('repel'))
    renderSwitcher(manager)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '2' }))

    expect(manager.getState().activeId).toBe('repel')
  })

  it('switches between interactions on subsequent key presses', () => {
    const manager = new InteractionManager<HandFrame>()
    manager.register(createFakeInteraction('attract'))
    manager.register(createFakeInteraction('repel'))
    manager.register(createFakeInteraction('vortex'))
    renderSwitcher(manager)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }))
    expect(manager.getState().activeId).toBe('attract')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '3' }))
    expect(manager.getState().activeId).toBe('vortex')
  })

  it('ignores keys outside the keymap', () => {
    const manager = new InteractionManager<HandFrame>()
    manager.register(createFakeInteraction('attract'))
    renderSwitcher(manager)

    expect(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }))
    }).not.toThrow()
    expect(manager.getState().activeId).toBeNull()
  })

  it('stops listening after unmount', () => {
    const manager = new InteractionManager<HandFrame>()
    manager.register(createFakeInteraction('attract'))
    const { unmount } = renderSwitcher(manager)
    unmount()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }))

    expect(manager.getState().activeId).toBeNull()
  })
})
