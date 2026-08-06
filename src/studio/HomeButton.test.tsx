import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { HomeButton } from './HomeButton'

describe('HomeButton', () => {
  it('renders an accessible button labeled for returning to Studio', () => {
    render(<HomeButton onClick={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Back to Studio' })).toBeInTheDocument()
  })

  it('calls onClick when clicked', () => {
    const onClick = vi.fn()
    render(<HomeButton onClick={onClick} />)

    fireEvent.click(screen.getByRole('button', { name: 'Back to Studio' }))

    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
