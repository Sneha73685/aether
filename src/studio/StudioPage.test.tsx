import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { StudioPage } from './StudioPage'
import { SIMULATION_CATALOG } from './simulationCatalog'

describe('StudioPage', () => {
  it('renders a card for every catalog entry, available and coming-soon alike', () => {
    render(<StudioPage onSelect={vi.fn()} />)

    for (const entry of SIMULATION_CATALOG) {
      expect(screen.getByText(entry.name)).toBeInTheDocument()
    }
  })

  it('calls onSelect with the kind of an available card when clicked', () => {
    const onSelect = vi.fn()
    render(<StudioPage onSelect={onSelect} />)

    fireEvent.click(screen.getByRole('button', { name: 'Launch Atlas' }))

    expect(onSelect).toHaveBeenCalledWith('galaxy')
  })

  it('never calls onSelect for a coming-soon card', () => {
    const onSelect = vi.fn()
    render(<StudioPage onSelect={onSelect} />)

    fireEvent.click(screen.getByRole('button', { name: 'Tempest (coming soon)' }))

    expect(onSelect).not.toHaveBeenCalled()
  })
})
