import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { parseRuntimeSimulationConfig, type SimulationKind } from './runtimeConfig'
import { StudioPage } from '../studio/StudioPage'
import { HomeButton } from '../studio/HomeButton'
import { SimulationLoading } from '../studio/SimulationLoading'
import { SimulationErrorBoundary } from '../studio/SimulationErrorBoundary'
import { SIMULATION_CATALOG } from '../studio/simulationCatalog'

/** The whole 3D stack (Three.js, React Three Fiber, drei, postprocessing,
 * engine, hand tracking) sits behind this one dynamic import — see the
 * header comment in `SimulationHost.tsx` for the bundle numbers. Studio
 * itself never needs any of it. */
const loadSimulationHost = () => import('./SimulationHost')
const SimulationHost = lazy(() => loadSimulationHost().then((m) => ({ default: m.SimulationHost })))

/** Warms the simulation chunk when a user shows intent (hovering or
 * focusing an available card), so the click itself rarely waits on the
 * network. Safe to call repeatedly — the module loader de-duplicates. A
 * failure here is ignored; the real load will retry and surface it. */
function preloadSimulationHost(): void {
  loadSimulationHost().catch(() => undefined)
}

/**
 * What the URL says should be on screen. The URL is the single source of
 * truth for navigation: `/` is Studio, `?simulation=<kind>` is a module
 * (with optional `?backend=`/`?count=` overrides — see
 * `runtimeConfig.ts`). Choosing a card or pressing Home pushes a history
 * entry, so refresh, direct links, and the browser's Back/Forward
 * buttons all land on the same view the user expects.
 *
 * Any `?simulation=` value — even an invalid one — means "open a module",
 * falling back to particles exactly as `parseRuntimeSimulationConfig`
 * already does; only a URL with no `simulation` param at all is Studio.
 */
interface Route {
  /** The raw query string, used as the SimulationHost `key` so any URL
   * change remounts the module from scratch. */
  search: string
  simulation: SimulationKind | null
  backend: ReturnType<typeof parseRuntimeSimulationConfig>['backend']
  count: number | undefined
}

function readRoute(search: string): Route {
  if (!new URLSearchParams(search).has('simulation')) {
    return { search, simulation: null, backend: 'auto', count: undefined }
  }
  const config = parseRuntimeSimulationConfig(search)
  return { search, simulation: config.simulation, backend: config.backend, count: config.count }
}

const BASE_TITLE = 'Aether'

function titleFor(simulation: SimulationKind | null): string {
  if (simulation === null) return `${BASE_TITLE} Studio`
  const entry = SIMULATION_CATALOG.find((candidate) => candidate.kind === simulation)
  return entry ? `${entry.name} · ${BASE_TITLE}` : BASE_TITLE
}

export function App() {
  const [route, setRoute] = useState<Route>(() => readRoute(window.location.search))

  useEffect(() => {
    const handlePopState = () => {
      setRoute(readRoute(window.location.search))
    }
    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [])

  useEffect(() => {
    document.title = titleFor(route.simulation)
  }, [route.simulation])

  const navigate = useCallback((search: string) => {
    const url = `${window.location.pathname}${search}`
    window.history.pushState(null, '', url)
    setRoute(readRoute(search))
  }, [])

  const handleSelectSimulation = useCallback(
    (kind: SimulationKind) => {
      navigate(`?simulation=${kind}`)
    },
    [navigate],
  )
  const handleGoHome = useCallback(() => {
    navigate('')
  }, [navigate])

  // Studio mounts neither SimulationEngineProvider nor HumanInputSystem —
  // the latter requests camera permission on mount, which the launcher
  // has no business triggering. Both live inside SimulationHost and
  // unmount (stopping the engine loop and the camera) on the way back.
  if (route.simulation === null) {
    return <StudioPage onSelect={handleSelectSimulation} onPreload={preloadSimulationHost} />
  }

  return (
    <>
      <SimulationErrorBoundary key={route.search} onGoHome={handleGoHome}>
        <Suspense fallback={<SimulationLoading />}>
          <SimulationHost
            key={route.search}
            simulation={route.simulation}
            backend={route.backend}
            count={route.count}
          />
        </Suspense>
      </SimulationErrorBoundary>
      <HomeButton onClick={handleGoHome} />
    </>
  )
}
