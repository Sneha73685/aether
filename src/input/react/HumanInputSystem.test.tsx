import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { useContext } from 'react'
import { HumanInputSystem } from './HumanInputSystem'
import { HumanInputContext } from './HumanInputContext'
import type { HumanInputProvider } from '../HumanInputProvider'
import type { HandFrame } from '../hand/HandFrame'

function createFakeProvider(): HumanInputProvider<HandFrame> {
  return {
    id: 'fake',
    status: { phase: 'idle' },
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    onFrame: vi.fn().mockReturnValue(() => undefined),
    onStatusChange: vi.fn().mockReturnValue(() => undefined),
  }
}

function ContextReader({
  onRead,
}: {
  onRead: (provider: HumanInputProvider<HandFrame> | null) => void
}) {
  const provider = useContext(HumanInputContext)
  onRead(provider)
  return null
}

describe('HumanInputSystem', () => {
  it('calls createProvider exactly once', () => {
    const createProvider = vi.fn(createFakeProvider)
    render(<HumanInputSystem createProvider={createProvider}>{null}</HumanInputSystem>)
    expect(createProvider).toHaveBeenCalledOnce()
  })

  it('calls start() on mount by default', () => {
    const provider = createFakeProvider()
    render(<HumanInputSystem createProvider={() => provider}>{null}</HumanInputSystem>)
    expect(provider.start).toHaveBeenCalledOnce()
  })

  it('does not call start() when autoStart is false', () => {
    const provider = createFakeProvider()
    render(
      <HumanInputSystem createProvider={() => provider} autoStart={false}>
        {null}
      </HumanInputSystem>,
    )
    expect(provider.start).not.toHaveBeenCalled()
  })

  it('calls stop() on unmount', () => {
    const provider = createFakeProvider()
    const { unmount } = render(
      <HumanInputSystem createProvider={() => provider}>{null}</HumanInputSystem>,
    )
    unmount()
    expect(provider.stop).toHaveBeenCalledOnce()
  })

  it('provides the same provider instance to consumers via context', () => {
    const provider = createFakeProvider()
    let observed: HumanInputProvider<HandFrame> | null = null

    render(
      <HumanInputSystem createProvider={() => provider}>
        <ContextReader
          onRead={(p) => {
            observed = p
          }}
        />
      </HumanInputSystem>,
    )

    expect(observed).toBe(provider)
  })

  it('does not throw when start() rejects', () => {
    const provider = createFakeProvider()
    provider.start = vi.fn().mockRejectedValue(new Error('camera denied'))
    expect(() => {
      render(<HumanInputSystem createProvider={() => provider}>{null}</HumanInputSystem>)
    }).not.toThrow()
  })
})
