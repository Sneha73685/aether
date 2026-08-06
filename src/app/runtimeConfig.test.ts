import { describe, expect, it } from 'vitest'
import { parseRuntimeSimulationConfig } from './runtimeConfig'

describe('parseRuntimeSimulationConfig', () => {
  it('defaults to simulation "particles", backend "auto", and no count override when the URL has no params', () => {
    expect(parseRuntimeSimulationConfig('')).toEqual({
      simulation: 'particles',
      backend: 'auto',
      count: undefined,
    })
  })

  it('reads an explicit simulation param', () => {
    expect(parseRuntimeSimulationConfig('?simulation=particles').simulation).toBe('particles')
    expect(parseRuntimeSimulationConfig('?simulation=galaxy').simulation).toBe('galaxy')
    expect(parseRuntimeSimulationConfig('?simulation=boids').simulation).toBe('boids')
  })

  it('is case-insensitive for the simulation param', () => {
    expect(parseRuntimeSimulationConfig('?simulation=GALAXY').simulation).toBe('galaxy')
  })

  it('falls back to "particles" for an unrecognized simulation value, rather than throwing', () => {
    expect(parseRuntimeSimulationConfig('?simulation=nebula').simulation).toBe('particles')
  })

  it('reads an explicit backend param', () => {
    expect(parseRuntimeSimulationConfig('?backend=cpu').backend).toBe('cpu')
    expect(parseRuntimeSimulationConfig('?backend=gpu').backend).toBe('gpu')
    expect(parseRuntimeSimulationConfig('?backend=auto').backend).toBe('auto')
  })

  it('is case-insensitive for the backend param', () => {
    expect(parseRuntimeSimulationConfig('?backend=GPU').backend).toBe('gpu')
  })

  it('falls back to "auto" for an unrecognized backend value, rather than throwing', () => {
    expect(parseRuntimeSimulationConfig('?backend=quantum').backend).toBe('auto')
  })

  it('reads a valid positive integer count', () => {
    expect(parseRuntimeSimulationConfig('?count=100000').count).toBe(100_000)
  })

  it('ignores a missing, zero, negative, or non-numeric count', () => {
    expect(parseRuntimeSimulationConfig('').count).toBeUndefined()
    expect(parseRuntimeSimulationConfig('?count=0').count).toBeUndefined()
    expect(parseRuntimeSimulationConfig('?count=-5').count).toBeUndefined()
    expect(parseRuntimeSimulationConfig('?count=not-a-number').count).toBeUndefined()
  })

  it('reads all three params together', () => {
    expect(parseRuntimeSimulationConfig('?simulation=galaxy&backend=gpu&count=500000')).toEqual({
      simulation: 'galaxy',
      backend: 'gpu',
      count: 500_000,
    })
  })
})
