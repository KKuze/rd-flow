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
     real `file:line` or `file::symbol` and a real spec symbol. Point at the code
     that realises the row, not at any line that satisfies the check,
   - *unfilled lines*, *says nothing beyond its template* — write the document
     with the user, or delete lines that do not apply,
   - *gate not green* — re-run `rd-flow tla check <name>` or
     `rd-flow dafny verify <name>`,
   - *cites the build output* — re-run `rd-flow dafny build <name> --target
     <target>`; the mapped code has to come from the current sources,
   - *waiting for an answer* — show the question to the user; do not answer
     or withdraw it yourself to clear the blocker,
   - *does not cite Q…* — write the answer into `requirements.md` with its
     id, and check that model and code follow it,
   - *check is stale* — the reason is in the message: the artefact or the tools
     changed, or a question was answered after it ran. Re-run that check; after
     an answer, first make the model follow it,
   - *changed / mapped / no longer mapped since the spec was closed* — re-read
     the changed file against each row it affects, for a changed
     specification all rows. Only if every row still holds, run
     `rd-flow validate <name> --accept-code` and tell the user what you
     checked. Never use the flag just to clear the blocker.
4. Re-run `rd-flow validate <name>` until it reports `passed`. It sets
   `current_phase` to `validate` itself; `rd-flow advance` cannot.
5. Optionally append a one-line summary to `.formal/steering/`.

## Notes

- `rd-flow validate <name>` exits 1 when blocked, so it works as a CI step.
- `--no-advance` runs the same checks without touching `current_phase`,
  which is useful for a mid-implementation progress read.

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

The spec is closed. Future work on it re-enters at `discovery`
(`rd-flow advance <name> discovery`).
