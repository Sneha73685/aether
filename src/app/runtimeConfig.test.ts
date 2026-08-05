import { describe, expect, it } from 'vitest'
import { parseRuntimeParticleConfig } from './runtimeConfig'

describe('parseRuntimeParticleConfig', () => {
  it('defaults to backend "auto" and no count override when the URL has neither param', () => {
    expect(parseRuntimeParticleConfig('')).toEqual({ backend: 'auto', count: undefined })
  })

  it('reads an explicit backend param', () => {
    expect(parseRuntimeParticleConfig('?backend=cpu').backend).toBe('cpu')
    expect(parseRuntimeParticleConfig('?backend=gpu').backend).toBe('gpu')
    expect(parseRuntimeParticleConfig('?backend=auto').backend).toBe('auto')
  })

  it('is case-insensitive for the backend param', () => {
    expect(parseRuntimeParticleConfig('?backend=GPU').backend).toBe('gpu')
  })

  it('falls back to "auto" for an unrecognized backend value, rather than throwing', () => {
    expect(parseRuntimeParticleConfig('?backend=quantum').backend).toBe('auto')
  })

  it('reads a valid positive integer count', () => {
    expect(parseRuntimeParticleConfig('?count=100000').count).toBe(100_000)
  })

  it('ignores a missing, zero, negative, or non-numeric count', () => {
    expect(parseRuntimeParticleConfig('').count).toBeUndefined()
    expect(parseRuntimeParticleConfig('?count=0').count).toBeUndefined()
    expect(parseRuntimeParticleConfig('?count=-5').count).toBeUndefined()
    expect(parseRuntimeParticleConfig('?count=not-a-number').count).toBeUndefined()
  })

  it('reads both params together, as the benchmark protocol URLs use', () => {
    expect(parseRuntimeParticleConfig('?backend=gpu&count=500000')).toEqual({
      backend: 'gpu',
      count: 500_000,
    })
  })
})
