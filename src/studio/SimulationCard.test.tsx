import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { SimulationCard } from './SimulationCard'
import type { SimulationCatalogEntry } from './simulationCatalog'

const AVAILABLE_ENTRY: SimulationCatalogEntry = {
  id: 'particles',
  name: 'Particle Playground',
  description: 'Attract and repel particles.',
  status: 'available',
  kind: 'particles',
  technologies: ['Three.js', 'MediaPipe Hands'],
  compute: 'CPU + GPU',
  gestures: ['Open Hand', 'Pinch'],
}

const COMING_SOON_ENTRY: SimulationCatalogEntry = {
  id: 'tempest',
  name: 'Tempest',
  description: 'Storm-scale fluid dynamics.',
  status: 'coming-soon',
  kind: null,
  technologies: [],
  compute: '',
  gestures: [],
}

describe('SimulationCard', () => {
  it('renders name, description, and metadata for an available entry', () => {
    render(<SimulationCard entry={AVAILABLE_ENTRY} onSelect={vi.fn()} />)

    expect(screen.getByText('Particle Playground')).toBeInTheDocument()
    expect(screen.getByText('Attract and repel particles.')).toBeInTheDocument()
    expect(screen.getByText('Three.js, MediaPipe Hands')).toBeInTheDocument()
    expect(screen.getByText('CPU + GPU')).toBeInTheDocument()
    expect(screen.getByText('Open Hand, Pinch')).toBeInTheDocument()
  })

  it('is a real, non-disabled button, so Enter/Space activation works without any extra wiring', () => {
    render(<SimulationCard entry={AVAILABLE_ENTRY} onSelect={vi.fn()} />)

    const button = screen.getByRole('button', { name: 'Launch Particle Playground' })
    expect(button.tagName).toBe('BUTTON')
    expect(button).not.toBeDisabled()
  })

  it('calls onSelect with the entry when clicked', () => {
    const onSelect = vi.fn()
    render(<SimulationCard entry={AVAILABLE_ENTRY} onSelect={onSelect} />)

    fireEvent.click(screen.getByRole('button', { name: 'Launch Particle Playground' }))

    expect(onSelect).toHaveBeenCalledWith(AVAILABLE_ENTRY)
  })

  it('renders a coming-soon entry as disabled, with a badge and no metadata', () => {
    render(<SimulationCard entry={COMING_SOON_ENTRY} onSelect={vi.fn()} />)

    expect(screen.getByText('Tempest')).toBeInTheDocument()
    expect(screen.getByText('Coming Soon')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tempest (coming soon)' })).toBeDisabled()
    expect(screen.queryByText('Technologies')).not.toBeInTheDocument()
  })

  it('does not call onSelect when a coming-soon card is clicked', () => {
    const onSelect = vi.fn()
    render(<SimulationCard entry={COMING_SOON_ENTRY} onSelect={onSelect} />)

    fireEvent.click(screen.getByRole('button', { name: 'Tempest (coming soon)' }))

    expect(onSelect).not.toHaveBeenCalled()
  })

  it('requests a preload on hover/focus of an available card only', () => {
    const onPreload = vi.fn()
    const { unmount } = render(
      <SimulationCard entry={AVAILABLE_ENTRY} onSelect={vi.fn()} onPreload={onPreload} />,
    )
    const button = screen.getByRole('button', { name: 'Launch Particle Playground' })
    fireEvent.pointerEnter(button)
    fireEvent.focus(button)
    expect(onPreload).toHaveBeenCalledTimes(2)
    unmount()

    const comingSoonPreload = vi.fn()
    render(
      <SimulationCard entry={COMING_SOON_ENTRY} onSelect={vi.fn()} onPreload={comingSoonPreload} />,
    )
    fireEvent.pointerEnter(screen.getByRole('button', { name: 'Tempest (coming soon)' }))
    expect(comingSoonPreload).not.toHaveBeenCalled()
  })
})
