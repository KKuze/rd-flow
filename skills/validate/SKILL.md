---
name: validate
description: Close the loop on an rd-flow spec by confirming every requirement maps to verified specs and shipping code. Use last.
---

# validate

## When to invoke

- Current phase is `implement` and `mapping.md` rows reference real code.

## Steps

1. Read `.formal/settings/rules/validation.md`.
2. Run `rd-flow validate <name>`. It does the mechanical work for you:
   artefact presence, the TLA+/Dafny gates, check freshness, and both ends
   of every `mapping.md` row. Findings land in `validation-report.md` and
   on `manifest.yaml.blockers`.
3. Read the report. For each blocker:
   - *unfilled or broken mapping row* — fix `mapping.md` so it cites a
     real `file:line` and a real spec symbol,
   - *gate not green* — re-run `rd-flow tla check <name>` or
     `rd-flow dafny verify <name>`,
   - *check is stale* — the artefact changed after it was checked
     (input hash mismatch); re-run that check,
   - *code changed since the spec was closed* — re-read the changed file
     against each row that cites it. Only if every row still holds, run
     `rd-flow validate <name> --accept-code` and tell the user what you
     checked. Never use the flag just to clear the blocker.
4. Re-run `rd-flow validate <name>` until it reports `passed`. It sets
   `current_phase` to `validate` itself — do not use `rd-flow advance` to
   force the phase past a blocker.
5. Optionally append a one-line summary to `.formal/steering/`.

## Notes

- `rd-flow validate <name>` exits 1 when blocked, so it works as a CI step.
- `--no-advance` runs the same checks without touching `current_phase`,
  which is useful for a mid-implementation progress read.
## Gates and `--force`

rd-flow refuses to move a spec forward while a required check is not
passing or is **stale** (its input files changed after the last run).
Never pass `--force` on your own initiative: ask the user first, and only
after explaining which gate is closed. Overrides are recorded in
`manifest.overrides`.

## Handoff

The spec is closed. Future work on it re-enters at `discovery`.
