/** Structurally compatible with a React ref, without importing React into
 * layers that need to stay framework-agnostic (the simulation/force layer,
 * in particular). Any `{ current: T }` — including a real `useRef` result,
 * since a mutable ref is assignable to a readonly-required shape — works
 * as one of these. */
export interface ReadableRef<T> {
  readonly current: T
}
