# Validation

Goal: confirm the spec is *closed*: every requirement has a verified
formal statement and a code location that realises it.

`rd-flow validate <name>` mechanises this. It writes
`validation-report.md` and mirrors the findings onto
`manifest.yaml.blockers`.

Rules:

1. Walk `mapping.md` top-to-bottom; for each row, confirm the cited code
   exists at the referenced `file:line` and the spec artefact it points
   at is in a passed/verified state in `manifest.yaml`.
2. Re-run TLA+ and Dafny checks if their last run pre-dates the artefact
   they checked. `rd-flow validate` reports this as a blocker rather than
   trusting a stale green.
3. A `skipped` check (tool not installed) is *not* a pass. Install the
   tool and re-run.
4. Mapped code that changed after the spec was closed is a blocker. Re-read
   the changed file against every row that cites it (fixing line numbers
   that moved) before confirming with `rd-flow validate <name>
   --accept-code`. If the code no longer matches the spec, fix the code or
   take the spec back through its phases instead.
5. Capture any remaining gaps as `blockers` on the manifest rather than
   silently closing the spec. Never force the phase forward with
   `rd-flow advance` to get past a blocker — fix the blocker.

Mapping row conventions the validator relies on:

- Left column: `<path-inside-spec-dir>::<symbol>`, e.g.
  `tla/model.tla::Inv` or `dafny/spec.dfy::Step`. The `::<symbol>` part is
  optional; when present it must occur in the file.
- Right column: `<path-from-project-root>[:<line>]`, e.g.
  `src/ledger.js:42`. Template placeholders like `(file:lineno)` block.

Exit condition: `manifest.yaml.current_phase` advances to `validate` with
empty blockers, and a one-line summary is appended to
`.formal/steering/` (optional but recommended).
