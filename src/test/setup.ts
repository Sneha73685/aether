import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

// Unmounts anything rendered via @testing-library/react between tests.
// Without this, DOM nodes from one test's render() stick around for the
// next test in the same file, and global queries like screen.getByText
// silently match against stale leftovers instead of the current render.
afterEach(() => {
  cleanup()
})
