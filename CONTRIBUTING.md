# Contributing

By participating in this project, you agree to abide by the
[Code of Conduct](./CODE_OF_CONDUCT.md). Found a bug or want to propose a feature? Use the
[issue templates](./.github/ISSUE_TEMPLATE/) — they ask for the specific details that speed up
triage (backend/URL params for bugs, existing ADRs to check for feature proposals).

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

See [`ROADMAP.md`](./ROADMAP.md) for what's done and what's next. Work happens one phase at a
time — a phase is considered done when its functionality is verified, its architecture is
documented (update `ARCHITECTURE.md` and the relevant guide under `docs/` if the structure
changed; add an ADR under `docs/decisions/` for a genuinely new structural decision — see
[`docs/decisions/README.md`](./docs/decisions/README.md)), and CI is green. Don't start work on
the next phase inside a PR aimed at the current one.

## Commit messages

Imperative mood, scoped to what changed and why it matters (not a restatement of the diff):

```
Add critically-damped spring option to AttractorForce

A plain proportional force combined with the simulation's drag was
badly underdamped at the strengths that feel right for gravity,
causing visible overshoot. AttractorForce now computes its own
damping term so it settles smoothly regardless of what else is
configured alongside it.
```

## Testing

- Prefer `@react-three/test-renderer` for anything that touches the R3F scene graph — jsdom
  has no WebGL context, and mocking `<Canvas>` by hand breaks the moment a component uses
  `useFrame`/`useThree`.
- Pure logic (force math, coordinate conversion, config) gets plain Vitest unit tests with no
  renderer involved.
