import type { SimulationKind } from '../app/runtimeConfig'
import { SIMULATION_CATALOG, type SimulationCatalogEntry } from './simulationCatalog'
import { SimulationCard } from './SimulationCard'
import './studio.css'

interface StudioPageProps {
  onSelect: (kind: SimulationKind) => void
}

/**
 * Aether's landing page — every registered simulation (built or
 * announced) as a grid of cards. The launcher this milestone exists to
 * add: previously the only way to reach the galaxy or boids modules was
 * knowing to type `?simulation=galaxy`/`?simulation=boids` by hand (see
 * `runtimeConfig.ts`). That URL-param path still works unchanged for
 * direct links and benchmarking (see `App.tsx`'s initial-view check) —
 * this page is the alternative, discoverable front door.
 */
export function StudioPage({ onSelect }: StudioPageProps) {
  const handleSelect = (entry: SimulationCatalogEntry) => {
    if (entry.kind === null) return
    onSelect(entry.kind)
  }

  return (
    <div className="studio">
      <div className="studio__intro">
        <h1 className="studio__title">Aether Studio</h1>
        <p className="studio__subtitle">
          A browser-native real-time graphics and simulation engine you manipulate with your bare
          hands. Choose an experience to begin.
        </p>
      </div>
      <div className="studio__grid">
        {SIMULATION_CATALOG.map((entry) => (
          <SimulationCard key={entry.id} entry={entry} onSelect={handleSelect} />
        ))}
      </div>
    </div>
  )
}
