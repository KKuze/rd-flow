---
name: dafny-refine
description: Refine an rd-flow TLA+ spec into a Dafny module with concrete types and contracts. Use after TLA+ checks have passed.
---

# dafny-refine

## When to invoke

- Current phase is `dafny-refine`.
- `rd-flow gate <name> dafny-refine` reports `"ok": true` (TLA+ check
  passed and the model has not changed since).

## Steps

1. Read `.formal/settings/rules/dafny-refinement.md`.
2. Run `rd-flow dafny scaffold <name>` if `dafny/spec.dfy` is missing.
3. For each TLA+ variable and action, add the corresponding Dafny
   datatype/field/method. Update the mapping table in
   `dafny/refinement.md`.
4. State `Inv` in Dafny and add `requires` / `ensures` clauses; do not yet
   discharge the proofs — that is the next phase.

## Gates and `--force`

rd-flow refuses to move a spec forward while a required check is not
passing or is **stale** (its input files changed after the last run).
Never pass `--force` on your own initiative: ask the user first, and only
after explaining which gate is closed. Overrides are recorded in
`manifest.overrides`.

## Handoff

Tell the user to invoke `dafny-prove`, or run `rd-flow dafny verify <name>`.
