import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { useContext } from 'react'
import { InteractionManagerProvider } from './InteractionManagerProvider'
import { InteractionManagerContext } from './InteractionManagerContext'
import type { InteractionManager } from '../InteractionManager'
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

function ContextReader({
  onRead,
}: {
  onRead: (manager: InteractionManager<HandFrame> | null) => void
}) {
  const manager = useContext(InteractionManagerContext)
  onRead(manager)
  return null
}

describe('InteractionManagerProvider', () => {
  it('calls createInteractions exactly once', () => {
    const createInteractions = vi.fn(() => [createFakeInteraction('a')])
    render(
      <InteractionManagerProvider createInteractions={createInteractions}>
        {null}
      </InteractionManagerProvider>,
    )
    expect(createInteractions).toHaveBeenCalledOnce()
  })

  it('registers every interaction the factory produces', () => {
    // A plain object property, not a bare `let`, captures the value from
    // the render-time callback below — TypeScript's control-flow
    // narrowing can collapse a `let` only ever reassigned inside a
    // closure down to `never` at the read site, since it doesn't track
    // that the closure runs synchronously during render() here.
    const captured: { manager: InteractionManager<HandFrame> | null } = { manager: null }
    const a = createFakeInteraction('a')
    const b = createFakeInteraction('b')

    render(
      <InteractionManagerProvider createInteractions={() => [a, b]}>
        <ContextReader
          onRead={(manager) => {
            captured.manager = manager
          }}
        />
      </InteractionManagerProvider>,
    )

    expect(a.init).toHaveBeenCalledOnce()
    expect(b.init).toHaveBeenCalledOnce()
    expect(captured.manager?.getState().registeredIds).toEqual(['a', 'b'])
  })

  it('activates initialActiveId once registration completes', () => {
    const a = createFakeInteraction('a')
    render(
      <InteractionManagerProvider createInteractions={() => [a]} initialActiveId="a">
        {null}
      </InteractionManagerProvider>,
    )
    expect(a.activate).toHaveBeenCalledOnce()
  })

  it('does not activate anything when initialActiveId is omitted', () => {
    const a = createFakeInteraction('a')
    render(
      <InteractionManagerProvider createInteractions={() => [a]}>
        {null}
      </InteractionManagerProvider>,
    )
    expect(a.activate).not.toHaveBeenCalled()
  })

  it('disposes the manager (and every interaction) on unmount', () => {
    const a = createFakeInteraction('a')
    const { unmount } = render(
      <InteractionManagerProvider createInteractions={() => [a]}>
        {null}
      </InteractionManagerProvider>,
    )
    unmount()
    expect(a.dispose).toHaveBeenCalledOnce()
  })

  it('provides the same manager instance to consumers via context', () => {
    const captured: {
      first: InteractionManager<HandFrame> | null
      second: InteractionManager<HandFrame> | null
    } = { first: null, second: null }

    render(
      <InteractionManagerProvider createInteractions={() => [createFakeInteraction('a')]}>
        <ContextReader
          onRead={(manager) => {
            captured.first = manager
          }}
        />
        <ContextReader
          onRead={(manager) => {
            captured.second = manager
          }}
        />
      </InteractionManagerProvider>,
    )

    expect(captured.first).toBe(captured.second)
    expect(captured.first).not.toBeNull()
  })
})
