import { useContext } from 'react'
import { SimulationEngineContext } from './SimulationEngineContext'
import type { SimulationEngine } from '../SimulationEngine'

export function useSimulationEngine(): SimulationEngine {
  const engine = useContext(SimulationEngineContext)
  if (!engine) {
    throw new Error('useSimulationEngine must be used within a <SimulationEngineProvider>')
  }
  return engine
}
