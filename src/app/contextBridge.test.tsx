import { describe, expect, it, vi } from 'vitest'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import { useContextBridge } from '@react-three/drei'
import { SimulationEngine } from '../engine/SimulationEngine'
import { SimulationEngineContext } from '../engine/react/SimulationEngineContext'
import { useSimulationEngine } from '../engine/react/useSimulationEngine'
import { HumanInputContext } from '../input/react/HumanInputContext'
import { useHumanInputProvider } from '../input/react/useHumanInputProvider'
import type { HumanInputProvider } from '../input/HumanInputProvider'
import type { HandFrame } from '../input/hand/HandFrame'

// App.tsx's Scene component can't be tested directly through
// @react-three/test-renderer: it renders a real <AetherCanvas>/<Canvas>,
// which needs a real WebGL context and ResizeObserver that jsdom doesn't
// provide — test-renderer is for scene *content*, not a real Canvas. This
// test instead exercises the exact mechanism Scene relies on (the same
// two contexts, the same useContextBridge call, the same consumer hooks)
// without a real Canvas in the way.

function createFakeProvider(): HumanInputProvider<HandFrame> {
  return {
    id: 'fake',
    status: { phase: 'running' },
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    onFrame: () => () => undefined,
    onStatusChange: () => () => undefined,
  }
}

describe('App composition: bridging engine/input context into the Canvas tree', () => {
  it('gives a component inside the bridge the same engine and provider instances as outside it', async () => {
    const engine = new SimulationEngine()
    const provider = createFakeProvider()
    let observedEngine: SimulationEngine | null = null
    let observedProvider: HumanInputProvider<HandFrame> | null = null

    function BridgedConsumer() {
      observedEngine = useSimulationEngine()
      observedProvider = useHumanInputProvider()
      return null
    }

    function BridgeHarness() {
      const ContextBridge = useContextBridge(SimulationEngineContext, HumanInputContext)
      return (
        <ContextBridge>
          <BridgedConsumer />
        </ContextBridge>
      )
    }

    await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <HumanInputContext.Provider value={provider}>
          <BridgeHarness />
        </HumanInputContext.Provider>
      </SimulationEngineContext.Provider>,
    )

    expect(observedEngine).toBe(engine)
    expect(observedProvider).toBe(provider)
  })
})
