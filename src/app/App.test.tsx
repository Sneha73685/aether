import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { App } from './App'

// App can only be exercised through jsdom for the Studio branch: once
// `view` names an actual simulation, App renders a real <AetherCanvas>/
// <Canvas>, which needs a real WebGL context jsdom doesn't provide (see
// contextBridge.test.tsx's identical note). Studio itself mounts neither
// Canvas nor HumanInputSystem (see App.tsx's early return), so it's safe
// to render directly here.

describe('App: Studio launcher', () => {
  it('renders the Studio landing page when the URL has no ?simulation= param', () => {
    render(<App />)

    expect(screen.getByText('Aether Studio')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Launch Particle Playground' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Launch Atlas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Launch Flock' })).toBeInTheDocument()
  })

  it('does not render a persistent Home button while already on Studio', () => {
    render(<App />)

    expect(screen.queryByRole('button', { name: 'Back to Studio' })).not.toBeInTheDocument()
  })
})
