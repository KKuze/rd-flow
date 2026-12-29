---
name: dafny-prove
description: Run Dafny verification on an rd-flow spec and iterate until proofs discharge. Use after `dafny-refine`.
---

# dafny-prove

## When to invoke

- Current phase is `dafny-prove` or `dafny-refine` has just declared the
  refinement complete.

## Steps

1. Read `.formal/settings/rules/dafny-proof.md`.
2. Run:
   ```
   rd-flow dafny verify <name>
   ```
3. Read `dafny/proof-report.md`:
   - `verified` → advance to `dafny-build` (optional) or skip to
     `implement`.
   - `failed` → proof obligations did not discharge. Add lemmas /
     strengthen `ensures` / split methods. An error in `contract.dfy` means
     `spec.dfy` promises less than the TLA+ model demands. `assume`,
     `{:axiom}` and the like are refused, not a way out. *differs from
     TLC* is a bug in rd-flow's translation: report it, do not work around it.
   - `error` → parse / resolution / type error, or the TLA+ check is not
     passing and fresh; fix that first.
   - `timeout` → split slow methods, add `{:vcs_split_on_every_assert}`,
     or raise `--timeout <sec>`.
   - `skipped` (no tooling) → block and request Dafny install.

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

On `verified`, invoke `dafny-build` if you want emitted code for the
implementation, or `implement` directly if hand-translating.
