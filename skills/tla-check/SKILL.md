---
name: tla-check
description: Run TLC against an rd-flow TLA+ model and triage the result. Use once `tla-model` reports the model is ready.
---

# tla-check

## When to invoke

- Current phase is `tla-check`, or `tla-model` has just declared the model
  ready.

## Steps

1. Read `.formal/settings/rules/tla-checking.md`.
2. Run:
   ```
   rd-flow tla check <name>
   ```
3. Read the produced `tla/check-report.md`:
   - `passed` → advance phase to `dafny-refine`. If the summary says that
     `dafny scaffold` will stop, change the model first and check again.
   - `failed`, *no reachable state lets … happen* → that action was not checked
     at all. Correct its guard or enlarge the constants. If the requirements
     make it impossible, that is a question for the user.
   - `failed` otherwise → a property was violated (invariant, deadlock, liveness,
     assertion). Extract the counter-example, copy a minimal form into
     `properties.md`, and loop. If the model does not say what the
     requirements say, fix it. If it does, ask the user: record the
     counter-example as a question (`rd-flow question add`), show it and
     wait for the answer.
   - `error` → TLC could not run the model (parse/semantic error, bad
     config, crash). Fix the `.tla` / `.cfg`; this is *not* a property
     violation.
   - `timeout` → the state space is too large for the configured timeout.
     Shrink constants in `model.cfg` or raise `--timeout <sec>` /
     `timeouts.tla` in `.formal/config.json`.
   - `skipped` (no tooling) → tell the user TLC must be installed
     (`rd-flow tools install --tool tla`); do not advance.
4. The module name inside `model.tla` must stay `model` (TLC requires it
   to match the file name).

5. Before you move on, settle every question (`rd-flow question list
   <name>`). After an answer, update `requirements.md` and the model, and
   check again. If nothing was ever asked, go through "Finding the
   questions" in `.formal/settings/rules/requirements.md` once more.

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

On pass, invoke `dafny-refine`.
