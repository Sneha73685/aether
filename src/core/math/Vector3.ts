/** Plain immutable 3-tuple, used at the boundaries between subsystems
 * (input, interactions, forces) that shouldn't depend on Three.js's
 * `Vector3` class just to pass a point around. */
export type Vector3Tuple = readonly [number, number, number]
