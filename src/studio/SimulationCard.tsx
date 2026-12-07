import type { SimulationCatalogEntry } from './simulationCatalog'

interface SimulationCardProps {
  entry: SimulationCatalogEntry
  onSelect: (entry: SimulationCatalogEntry) => void
  /** Fired on pointer enter / focus of an available card only. */
  onPreload?: () => void
}

/**
 * One Studio tile. A plain `<button>` — not a `<div onClick>` — so Enter/
 * Space activation, focus-visible styling, and the disabled "Coming Soon"
 * state all come from the platform for free rather than being
 * hand-rolled. `disabled` (not just a visual style) on coming-soon cards:
 * they have no `kind` to launch, so there's nothing a click or keypress
 * could legitimately do.
 */
export function SimulationCard({ entry, onSelect, onPreload }: SimulationCardProps) {
  const isAvailable = entry.status === 'available'
  const handleIntent = isAvailable ? onPreload : undefined

  return (
    <button
      type="button"
      className="studio-card"
      disabled={!isAvailable}
      onClick={() => {
        onSelect(entry)
      }}
      onPointerEnter={handleIntent}
      onFocus={handleIntent}
      aria-label={isAvailable ? `Launch ${entry.name}` : `${entry.name} (coming soon)`}
    >
      <div className="studio-card__header">
        <h2 className="studio-card__name">{entry.name}</h2>
        {!isAvailable && <span className="studio-card__badge">Coming Soon</span>}
      </div>
      <p className="studio-card__description">{entry.description}</p>
      {isAvailable && (
        <dl className="studio-card__meta">
          <div className="studio-card__meta-row">
            <dt>Technologies</dt>
            <dd>{entry.technologies.join(', ')}</dd>
          </div>
          <div className="studio-card__meta-row">
            <dt>Compute</dt>
            <dd>{entry.compute}</dd>
          </div>
          <div className="studio-card__meta-row">
            <dt>Gestures</dt>
            <dd>{entry.gestures.join(', ')}</dd>
          </div>
        </dl>
      )}
    </button>
  )
}
