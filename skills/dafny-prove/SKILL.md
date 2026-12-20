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
     `implement`. If the summary carries a *nothing was verified*
     warning, the spec has no proof obligations — treat that as a gap,
     not a success.
   - `failed` → proof obligations did not discharge. Add lemmas /
     strengthen `ensures` / split methods. Avoid `assume`/`{:axiom}`
     unless documented in `refinement.md`.
   - `error` → parse / resolution / type error; fix the program first.
   - `timeout` → split slow methods, add `{:vcs_split_on_every_assert}`,
     or raise `--timeout <sec>`.
   - `skipped` (no tooling) → block and request Dafny install.

## Gates and `--force`

rd-flow refuses to move a spec forward while a required check is not
passing or is **stale** (its input files changed after the last run).
Never pass `--force` on your own initiative: ask the user first, and only
after explaining which gate is closed. Overrides are recorded in
`manifest.overrides`.

## Handoff

On `verified`, invoke `dafny-build` if you want emitted code for the
implementation, or `implement` directly if hand-translating.
