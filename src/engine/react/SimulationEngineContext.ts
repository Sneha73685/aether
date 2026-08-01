import { createContext } from 'react'
import type { SimulationEngine } from '../SimulationEngine'

export const SimulationEngineContext = createContext<SimulationEngine | null>(null)
