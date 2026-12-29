# Requirements — Phase gates and check staleness

> Spec: `phase-gates`

## Functional requirements

- F1. Every check run (TLC, `dafny verify`, `dafny build`) records a verdict
  and a hash of its inputs as they were when the run *started*. TLC reads
  the files in `tla/`; `dafny verify` those and the Dafny sources, because
  its contract is derived from the model; `dafny build` the Dafny sources.
  The tools that read a file count as part of it: replacing rd-flow's own
  rules, TLC or Dafny is like editing it. A TLC run also records how many
  questions had been answered, and passes only if every action of the model
  happened at least once.
- F2. A check is fresh iff its verdict is the passing one (`passed` /
  `verified` / `built`) and what it recorded equals what a run would record
  now.
- F3. Gates: entering `dafny-refine` / `dafny-prove` requires fresh TLA+;
  entering `dafny-build` / `implement` / `validate` requires fresh TLA+ and
  Dafny. Other phases are ungated.
- F4. Explicit transitions (`dafny scaffold`, `dafny build`, `impl scaffold`,
  `advance`) refuse a closed gate unless `--force`, which records an
  override for the phase being entered. A scaffold run again in a later phase
  leaves the phase alone; in particular it does not reopen a closed spec.
- F5. Automatic transitions (a check succeeding moves `current_phase`
  forward) must obey the same gates.
- F6. `validate` enters the `validate` phase only when its gate is open and
  either no mapped code is output of `dafny build`, or the build for that
  target is fresh. A build whose output is not mapped does not matter, whatever
  became of it.
- F7. Nothing else enters the `validate` phase, not even with `--force`.
- F8. Questions about the requirements can be asked and settled at any time.
  While one is open, every gate of F3 is closed, and `--force` does not pass
  it; ungated phases and running checks are not affected.
- F9. Answering a question makes every TLA+ result from before the answer
  stale, also one of a run still in progress: the model has to be looked at
  again, even if it stays as it is. Withdrawing a question does not. A Dafny
  result stays: it is about the model, whose check is needed anyway.

## Non-functional requirements

- NF1. Users may edit the files in `tla/` and `dafny/` at any time,
  including while a check on them is running.
- NF2. Several different checks may run concurrently (separate shells).
- NF3. Each update of the manifest is atomic, so that parallel checks cannot
  lose each other's result: a per-spec lock and an atomic rename
  (`src/utils/lock.js`), tested in `test/manifest.test.js`. The model assumes
  this.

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
  every gate is closed, and no step enters a gated phase, forced or not.
- INV6 `AnswerNeedsNewCheck`. An answer closes every gate, and a TLC run that
  started before it does not open one.

## Liveness / progress (candidates for `[]<>` properties)

- None required. Tools may legitimately fail forever; progress is the
  user's responsibility. (Reachability of `validate` is spot-checked as a
  sanity property, see `properties.md`.)

## Acceptance criteria

- A1. TLC finds no violation of INV1–INV6 over the bounded model
  (2 contents per file, all verdict classes, concurrent runs, forced
  overrides).
- A2. Any violation TLC finds in the current code is either fixed in the
  code (and the model updated to match), or recorded as accepted in the
  counter-example bank with a reason.
- A3. Each invariant is mirrored by at least one `node:test` case against
  the real implementation.
