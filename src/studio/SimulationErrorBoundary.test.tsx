import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { SimulationErrorBoundary } from './SimulationErrorBoundary'

function Thrower({ error }: { error: Error }): never {
  throw error
}

describe('SimulationErrorBoundary', () => {
  beforeEach(() => {
    // React logs caught render errors; the boundary logs too. Both are
    // expected here and would only clutter the test output.
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders children when nothing throws', () => {
    render(
      <SimulationErrorBoundary onGoHome={vi.fn()}>
        <p>scene</p>
      </SimulationErrorBoundary>,
    )
    expect(screen.getByText('scene')).toBeInTheDocument()
  })

  it('explains a WebGL failure specifically', () => {
    render(
      <SimulationErrorBoundary onGoHome={vi.fn()}>
        <Thrower error={new Error('Error creating WebGL context.')} />
      </SimulationErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('WebGL is not available')
  })

  it('explains a chunk download failure specifically', () => {
    render(
      <SimulationErrorBoundary onGoHome={vi.fn()}>
        <Thrower error={new TypeError('Failed to fetch dynamically imported module: /x.js')} />
      </SimulationErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the simulation')
  })

  it('offers a way back to Studio', () => {
    const onGoHome = vi.fn()
    render(
      <SimulationErrorBoundary onGoHome={onGoHome}>
        <Thrower error={new Error('boom')} />
      </SimulationErrorBoundary>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Return to Studio' }))
    expect(onGoHome).toHaveBeenCalledOnce()
  })
})
