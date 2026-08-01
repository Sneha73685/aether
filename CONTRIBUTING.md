# Contributing

## Setup

```bash
npm install
npm run dev
```

Node 20+ is required (see `engines` in `package.json`).

## Before opening a PR

Run the full gate locally — it's the same one CI runs:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
```

A pre-commit hook already runs ESLint + Prettier on staged files, and a pre-push hook runs
`typecheck` + `test`. If a hook fails, fix the underlying issue rather than skipping it
(`--no-verify` is not used in this project).

## Code standards

- **Strict TypeScript.** No `any` without a comment explaining why it's unavoidable. Prefer
  `unknown` at boundaries and narrow explicitly.
- **One responsibility per module.** If a component both computes and renders, split it.
- **No premature abstraction.** Duplication across two or three call sites is fine; don't
  introduce a generic system until a third real use case demands it.
- **Comments explain _why_, not _what_.** Only write one when the reasoning isn't obvious from
  the code itself (a workaround, a non-obvious constraint, a perf tradeoff).
- **Config over magic numbers.** Tunable constants belong in `core/config`, not inline in JSX.

## Development follows the roadmap phases

See the roadmap in `README.md`. Work happens one phase at a time — a phase is considered done
when its functionality is verified, its architecture is documented (update `ARCHITECTURE.md`
if the structure changed), and CI is green. Don't start Phase _N+1_ work inside a PR aimed at
Phase _N_.

## Commit messages

Imperative mood, scoped to what changed and why it matters (not a restatement of the diff):

```
Add instanced particle renderer for CPU simulation

Phase 2: renders particle positions from the CPU simulation buffer via
InstancedMesh so the update loop has something to drive before GPU
compute lands in Phase 5.
```

## Testing

- Prefer `@react-three/test-renderer` for anything that touches the R3F scene graph — jsdom
  has no WebGL context, and mocking `<Canvas>` by hand breaks the moment a component uses
  `useFrame`/`useThree`.
- Pure logic (force math, coordinate conversion, config) gets plain Vitest unit tests with no
  renderer involved.
