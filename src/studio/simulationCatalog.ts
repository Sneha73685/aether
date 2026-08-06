import type { SimulationKind } from '../app/runtimeConfig'

/**
 * One entry per simulation the Studio landing page can show — both the
 * three that actually launch (`kind` set, `status: 'available'`) and the
 * announced-but-unbuilt ones (`kind: null`, `status: 'coming-soon'`).
 * `kind` is `SimulationKind | null` rather than always-`SimulationKind` so
 * "coming soon" cards can't accidentally be wired to `onSelect` — there's
 * nothing a `null` kind could launch.
 */
export interface SimulationCatalogEntry {
  id: string
  name: string
  description: string
  status: 'available' | 'coming-soon'
  kind: SimulationKind | null
  technologies: readonly string[]
  compute: string
  gestures: readonly string[]
}

/**
 * The Studio's full catalog, in display order. Technologies/compute/
 * gestures for the three available modules are drawn from what each
 * module's own docs already claim (`docs/galaxy/README.md`,
 * `docs/boids/README.md`, this repo's root `README.md`'s tech-stack
 * table) — this file doesn't introduce any new capability, it just
 * surfaces existing ones as launcher metadata.
 */
export const SIMULATION_CATALOG: readonly SimulationCatalogEntry[] = [
  {
    id: 'particles',
    name: 'Particle Playground',
    description:
      'Attract, repel, and reshape thousands of glowing particles in real time, driven entirely by your bare hands.',
    status: 'available',
    kind: 'particles',
    technologies: ['Three.js', 'React Three Fiber', 'GPUComputationRenderer', 'MediaPipe Hands'],
    compute: 'CPU + GPU (auto-selectable)',
    gestures: ['Open Hand', 'Closed Fist', 'Pinch', 'Point', 'Swipe'],
  },
  {
    id: 'galaxy',
    name: 'Atlas',
    description:
      'A hand-tracked spiral galaxy — distort orbits, compress stars inward, and send density waves rippling through the disk.',
    status: 'available',
    kind: 'galaxy',
    technologies: ['Three.js', 'React Three Fiber', 'MediaPipe Hands'],
    compute: 'CPU',
    gestures: ['Open Hand', 'Pinch', 'Swipe'],
  },
  {
    id: 'boids',
    name: 'Flock',
    description:
      'A Craig Reynolds-style boids flock, steered by local peer rules — introduce a predator, follow a leader, or scatter the formation.',
    status: 'available',
    kind: 'boids',
    technologies: ['Three.js', 'React Three Fiber', 'MediaPipe Hands'],
    compute: 'CPU',
    gestures: ['Open Hand', 'Point', 'Swipe'],
  },
  {
    id: 'tempest',
    name: 'Tempest',
    description: 'Storm-scale fluid and wind dynamics.',
    status: 'coming-soon',
    kind: null,
    technologies: [],
    compute: '',
    gestures: [],
  },
  {
    id: 'aurora',
    name: 'Aurora',
    description: 'Volumetric light fields, shaped by hand.',
    status: 'coming-soon',
    kind: null,
    technologies: [],
    compute: '',
    gestures: [],
  },
  {
    id: 'event-horizon',
    name: 'Event Horizon',
    description: 'Gravitational lensing around a simulated black hole.',
    status: 'coming-soon',
    kind: null,
    technologies: [],
    compute: '',
    gestures: [],
  },
]
