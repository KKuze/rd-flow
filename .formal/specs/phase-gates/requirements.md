# Requirements — Phase gates and check staleness

> Spec: `phase-gates`

## Functional requirements

- F1. Every check run (TLC, `dafny verify`, `dafny build`) records a verdict
  and a hash of its inputs as they were when the run *started*. TLC reads
  the files in `tla/`; `dafny verify` those and the Dafny sources, because
  its contract is derived from the model; `dafny build` the Dafny sources.
- F2. A check is fresh iff its verdict is the passing one (`passed` /
  `verified` / `built`) and its recorded hash equals the current inputs.
- F3. Gates: entering `dafny-refine` / `dafny-prove` requires fresh TLA+;
  entering `dafny-build` / `implement` / `validate` requires fresh TLA+ and
  Dafny. Other phases are ungated.
- F4. Explicit transitions (`dafny scaffold`, `dafny build`, `impl scaffold`,
  `advance`) refuse a closed gate unless `--force`, which records an
  override for the phase being entered.
- F5. Automatic transitions (a check succeeding moves `current_phase`
  forward) must obey the same gates.
- F6. `validate` enters the `validate` phase only when its gate is open and
  no attempted build ended unsuccessfully.
- F7. Nothing else enters the `validate` phase, not even with `--force`.
- F8. Questions about the requirements can be asked and settled at any time.
  While one is open, every gate of F3 is closed; ungated phases and running
  checks are not affected.

## Non-functional requirements

- NF1. Users may edit the files in `tla/` and `dafny/` at any time,
  including while a check on them is running.
- NF2. Several different checks may run concurrently (separate shells).

## Invariants (candidates for TLA+ `Inv`)

- INV1 `NoCreditForUnseenContent`. A fresh check examined exactly the
  content currently on disk.
- INV2 `NonPassingNeverOpens`. A gate is open only if every required check's
  verdict is the passing one — `skipped`, `failed`, `error`, `timeout`
  never open a gate.
- INV3 `EntrySound`. Whenever the spec is in a gated phase, it entered that
  phase with the gate open, or an override for that phase is recorded.
- INV4 `ClosedOnlyByValidate`. A spec in the `validate` phase got there
  through its open gate, never by an override.
- INV5 `OpenQuestionCloses`, `NoEntryWhileAsking`. While a question is open,
  every gate is closed, and no step enters a gated phase without a recorded
  override.

## Liveness / progress (candidates for `[]<>` properties)

- None required. Tools may legitimately fail forever; progress is the
  user's responsibility. (Reachability of `validate` is spot-checked as a
  sanity property, see `properties.md`.)

## Acceptance criteria

- A1. TLC finds no violation of INV1–INV5 over the bounded model
  (2 contents per file, all verdict classes, concurrent runs, forced
  overrides).
- A2. Any violation TLC finds in the current code is either fixed in the
  code (and the model updated to match), or recorded as accepted in the
  counter-example bank with a reason.
- A3. Each invariant is mirrored by at least one `node:test` case against
  the real implementation.

## Open questions

- Q1. ~~Concurrent `updateManifest` calls are read-modify-write without a
  lock; parallel checks can lose each other's update.~~ **Resolved in
  stage 2**: per-spec lock + atomic rename (`src/utils/lock.js`), covered by
  `test/manifest.test.js`. This justifies the model's assumption that each
  manifest update is atomic.
