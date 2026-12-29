# Validation

Goal: confirm the spec is *closed*: every requirement has a verified
formal statement and a code location that realises it.

`rd-flow validate <name>` mechanises this. It writes
`validation-report.md` and mirrors the findings onto
`manifest.yaml.blockers`.

Rules:

1. Walk `mapping.md` top-to-bottom; for each row, confirm the cited code
   exists at the referenced place and the spec artefact it points
   at is in a passed/verified state in `manifest.yaml`.
2. Re-run TLA+ and Dafny checks if their last run pre-dates the artefact
   they checked, the tools in use, or, for TLA+, the last answer. `rd-flow validate` reports this as a blocker rather than
   trusting a stale green.
3. A `skipped` check (tool not installed) is *not* a pass. Install the
   tool and re-run.
4. Code or specification that changed after the spec was closed is a blocker.
   Re-read the changed file against every row it affects (fixing line numbers
   that moved) before confirming with `rd-flow validate <name>
   --accept-code`. If the code no longer matches the spec, fix the code or
   take the spec back through its phases instead.
5. Capture any remaining gaps as `blockers` on the manifest rather than
   silently closing the spec. Fix the blocker; `rd-flow advance`
   cannot close a spec.
6. An open question is a blocker, and so is an answered one that
   `requirements.md` does not cite. Confirm by eye that the text, the model
   and the code follow the answer; the command only looks for the id.

7. `brief.md`, `requirements.md` and `plan.md` must have no line left as the
   template had it. Write it or delete it.

Mapping row conventions the validator relies on:

- Left column: `<path-inside-spec-dir>::<symbol>`, e.g.
  `tla/model.tla::Inv` or `dafny/spec.dfy::Step`. The `::<symbol>` part is
  optional; when present it must occur in the file, outside comments. Every
  operation of the contract needs a row.
- Right column: `<path-from-project-root>:<line>` or
  `<path-from-project-root>::<symbol>`, e.g. `src/ledger.js:42` or
  `src/ledger.js::withdraw`. A whole file is not accepted. It has to be code of the project, not
  part of the specification. Template placeholders like `(file:lineno)` block.

Before closing, check by eye what the command cannot: that each row is true,
that code the cited files rely on is mapped too, and that every requirement
is covered.

Exit condition: `manifest.yaml.current_phase` advances to `validate` with
empty blockers, and a one-line summary is appended to
`.formal/steering/` (optional but recommended).
