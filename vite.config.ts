/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // The 3D vendor chunk (three + React Three Fiber + drei +
    // postprocessing) is inherently ~800 KB minified. It is loaded only
    // when a simulation opens — never on the Studio landing page (see
    // src/app/SimulationHost.tsx) — so the default 500 KB warning is
    // noise for it, not a signal.
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              // React is needed by both Studio and the simulations. Its
              // own group (checked first) stops it being swept into
              // three-vendor below as a dependency, which would make the
              // Studio entry chunk statically import the whole 3D stack.
              name: 'react-vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 20,
            },
            {
              // Kept separate from app code so a deploy that only touches
              // Aether's own modules doesn't invalidate the browser's
              // cached copy of the (much larger, rarely-changing) 3D stack.
              name: 'three-vendor',
              test: /[\\/]node_modules[\\/](three|three-stdlib|@react-three|postprocessing|maath|camera-controls|troika-|@monogrid|meshline|stats-gl|its-fine|zustand|suspend-react|react-use-measure)/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      exclude: ['src/main.tsx', 'src/test/**'],
    },
  },
})
