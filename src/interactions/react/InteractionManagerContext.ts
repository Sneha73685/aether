import { createContext } from 'react'
import type { InteractionManager } from '../InteractionManager'
import type { HandFrame } from '../../input/hand/HandFrame'

// Typed to HandFrame today, same rationale as HumanInputContext: if a
// second input domain ever drives its own interaction set, it gets its
// own context rather than this one growing a union type.
export const InteractionManagerContext = createContext<InteractionManager<HandFrame> | null>(null)
