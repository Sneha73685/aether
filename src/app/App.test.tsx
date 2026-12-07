import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { App } from './App'

// SimulationHost is the lazily-loaded module holding the whole 3D stack;
// it needs a real WebGL context jsdom doesn't provide (see
// contextBridge.test.tsx). Stubbed here so these tests cover App's own
// job — routing, history, loading/error wiring — not rendering.
vi.mock('./SimulationHost', () => ({
  SimulationHost: ({
    simulation,
    backend,
    count,
  }: {
    simulation: string
    backend: string
    count: number | undefined
  }) => (
    <div data-testid="simulation-host">
      {simulation}:{backend}:{count ?? 'default'}
    </div>
  ),
}))

function setUrl(search: string) {
  window.history.replaceState(null, '', `/${search}`)
}

describe('App', () => {
  beforeEach(() => {
    setUrl('')
  })

  afterEach(() => {
    setUrl('')
  })

  it('renders the Studio landing page when the URL has no ?simulation= param', () => {
    render(<App />)

    expect(screen.getByText('Aether Studio')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Launch Particle Playground' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Launch Atlas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Launch Flock' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back to Studio' })).not.toBeInTheDocument()
    expect(document.title).toBe('Aether Studio')
  })

  it('never loads the simulation host (and therefore never asks for the camera) on Studio', () => {
    render(<App />)

    expect(screen.queryByTestId('simulation-host')).not.toBeInTheDocument()
  })

  it('opens a module from its card and records it in the URL', async () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Launch Atlas' }))

    expect(await screen.findByTestId('simulation-host')).toHaveTextContent('galaxy:auto:default')
    expect(window.location.search).toBe('?simulation=galaxy')
    expect(document.title).toBe('Atlas · Aether')
    expect(screen.getByRole('button', { name: 'Back to Studio' })).toBeInTheDocument()
  })

  it('returns to Studio from the Home button and clears the URL', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Launch Flock' }))
    await screen.findByTestId('simulation-host')

    fireEvent.click(screen.getByRole('button', { name: 'Back to Studio' }))

    expect(screen.getByText('Aether Studio')).toBeInTheDocument()
    expect(window.location.search).toBe('')
  })

  it('honours a direct link, including backend and count overrides', async () => {
    setUrl('?simulation=particles&backend=cpu&count=5000')
    render(<App />)

    expect(await screen.findByTestId('simulation-host')).toHaveTextContent('particles:cpu:5000')
  })

  it('follows the browser Back button between Studio and a module', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Launch Particle Playground' }))
    await screen.findByTestId('simulation-host')

    act(() => {
      setUrl('')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    expect(screen.getByText('Aether Studio')).toBeInTheDocument()
  })
})
