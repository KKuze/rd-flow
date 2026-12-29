# Brief — Phase gates and check staleness

> Spec ID: `phase-gates`
> Created: 2026-12-20

## What we're solving

rd-flow's value rests on one promise: a spec only moves forward when the
checks it depends on have *passed on the content that is on disk now*.
That promise is implemented by `src/services/integrity.js` (input hashes,
staleness, `enforceGate`) together with every place that writes
`manifest.current_phase`:

| Transition                         | Code                              |
| ---------------------------------- | --------------------------------- |
| `tla scaffold` → tla-model         | `tla.js` `scaffold`               |
| TLC pass → dafny-refine            | `tla.js` `runCheck`               |
| `dafny scaffold` → dafny-refine    | `dafny.js` `scaffold` (gated)     |
| Dafny verified → dafny-build       | `dafny.js` `runVerify`            |
| `dafny build` start (gated), built → implement | `dafny.js` `runBuild` |
| `impl scaffold` → implement        | `implementation.js` (gated)       |
| `advance <phase>`                  | `workflow.js` `advance` (gated)   |
| `validate` → validate              | `validate.js` `runValidate`       |

This spec models that logic in TLA+ so TLC can explore interleavings a
test suite would not enumerate — in particular files being edited while a
check is running, and forced overrides.

## Why now

The gate logic landed in PR #5. Finding design holes before stage 2
builds on top of it is cheapest now. It is also rd-flow's first real
dogfooding run.

## Out of scope

- Concurrent writers to `manifest.yaml` (read-modify-write races). The
  model treats each manifest update as atomic; since stage 2 the code
  enforces that with a lock (requirements.md NF3).
- The internals of TLC / Dafny: their verdicts are nondeterministic inputs.
- Report rendering, `status.md`, tool installation.
- Hash collisions (content is modelled as content-addressed values).

## Glossary

- **Fresh**: a check whose verdict is passing and whose recorded input
  hash equals the hash of the current inputs.
- **Gate(p)**: the set of checks that must be fresh to enter phase `p`.
- **Override**: entering a phase with `--force` while its gate is closed;
  recorded in `manifest.overrides`.
