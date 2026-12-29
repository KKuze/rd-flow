---
name: implement
description: Build the implementation plan and code mapping from a verified rd-flow spec. Use only after Dafny verification has passed.
---

# implement

## When to invoke

- Current phase is `implement`.
- `rd-flow gate <name> implement` reports `"ok": true` (TLA+ passed,
  Dafny verified, neither stale).

## Steps

1. Read `.formal/settings/rules/implementation.md`.
2. Run `rd-flow impl scaffold <name>` if `implementation/plan.md` does not
   yet exist.
3. Fill `plan.md`: every component lists the Dafny method or TLA+ action
   it realises. No template line may be left.
4. Maintain `mapping.md` as code lands. Each spec row points at a real
   `file:line` or `file::symbol`; the header of `mapping.md` documents the exact
   reference format `rd-flow validate` expects.

5. If the code has to decide something the spec does not say, stop and
   record a question (`rd-flow question add <name> ...`) instead of deciding
   it. Validation blocks until it is settled.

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

Tell the user to invoke `validate` once code and mapping are in sync.
`rd-flow validate <name> --no-advance` is a safe progress read at any
point during implementation.
