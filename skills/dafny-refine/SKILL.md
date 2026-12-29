---
name: dafny-refine
description: Implement the Dafny contract that rd-flow derives from a TLA+ spec. Use after TLA+ checks have passed.
---

# dafny-refine

## When to invoke

- Current phase is `dafny-refine`.
- `rd-flow gate <name> dafny-refine` reports `"ok": true` (TLA+ check
  passed and the model has not changed since).

## Steps

1. Read `.formal/settings/rules/dafny-refinement.md`.
2. Run `rd-flow dafny scaffold <name>` if `dafny/spec.dfy` is missing. It
   derives `model.dfy` and `contract.dfy` from the TLA+ model and writes the
   operations to implement into `spec.dfy`. If it reports something outside
   the supported TLA+ subset, rewrite that part of the model and re-run
   `rd-flow tla check <name>`.
3. Fill in the bodies in `dafny/spec.dfy`. Never edit `model.dfy` or
   `contract.dfy`: they are overwritten. If the contract is not what is
   wanted, change the model.
4. Note any representation of your own in `dafny/refinement.md`. Do not yet
   discharge the proofs — that is the next phase.

## Gates and `--force`

rd-flow refuses to move a spec forward while a required check is not
passing or is **stale** (its input files, rd-flow or the tools changed after
the last run, or a question was answered since), or while a question about the
requirements is open. `--force` does not pass an open question; only an answer
from the user, or withdrawing the question, does.
Never pass `--force` on your own initiative: ask the user first, and only
after explaining which gate is closed. Overrides are recorded in
`manifest.overrides`.

## Handoff

Tell the user to invoke `dafny-prove`, or run `rd-flow dafny verify <name>`.
