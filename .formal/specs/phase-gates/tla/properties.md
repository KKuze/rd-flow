# TLA+ properties — phase-gates

One line per property in `model.tla`, linked to `requirements.md`.

## Safety

- `TypeOK` — every variable carries the type its declaration suggests.
- `NoCreditForUnseenContent` (INV1) — a fresh check examined exactly the
  content currently on disk. Holds because the input hash is taken when the
  run *starts* (F1); hashing at finish would credit edits made mid-run.
- `NonPassingNeverOpens` (INV2) — a gate is open only if every required
  check's verdict is the passing one; `skipped` / `failed` / `error` /
  `timeout` never open a gate.
- `EntrySound` (INV3) — a gated phase was entered with its gate open, or via
  a recorded `--force` override; never silently.
- `ClosedOnlyByValidate` (INV4) — the `validate` phase is entered through its
  open gate only; an override never closes a spec (F7).
- `OpenQuestionCloses` (INV5) — while a question is open, no gated phase has
  an open gate.
- `Inv` — conjunction of the above; the invariant in `model.cfg`.
- `AutoAdvanceOwnFresh` (action property, D1) — a check that moves the
  phase on finishing is itself fresh afterwards.
- `AutoAdvanceNeverRegresses` (action property, D2) — finishing a check
  never moves the phase backwards.
- `NoEntryWhileAsking` (action property, INV5) — while a question is open, no
  step enters a gated phase, forced or not. Unlike
  `OpenQuestionCloses` it also catches a transition that does not ask the
  gate: TLC violates it in 4 steps if `open` in `FinishCheck` looks at the
  checks only, and in 3 if `Enter` lets `--force` pass.
- `AnswerNeedsNewCheck` (action property, INV6) — an answer closes every gate,
  and a TLC run that started before it cannot open one. TLC violates it in 4
  steps if `Settle` leaves `running` as it is, and `Inv` in 5 if it leaves
  `hash`.

## Liveness

None required (see requirements.md). Sanity reachability, checked ad hoc
with a probe module (`~(phase = "validate" /\ entry = "open" /\ build
pending)` as an invariant): TLC produces a 6-step trace through open gates,
so the model is not vacuous.

## Model bounds

- `Contents = {c0, c1}` per file — enough to express "edited" vs
  "unchanged", and reverting an edit (content-addressed hashes).
- Non-passing verdicts collapsed to `failed` (= failed/error/timeout) and
  `skipped`.
- Ungated phases collapsed to `tla-model`.
- Questions reduced to whether any is open (`asking`); `Settle(left, answered)`
  leaves others open or not. Answers are not counted: what TLC read before the
  last one becomes `Outdated`.
- A change of the tools is an `Edit` of the files they read.
- Result: 51,882,644 states generated, 3,418,800 distinct, no error.

## Counter-example bank

The first three were found without `open` in the definition of `move` in
`FinishCheck`, i.e. the code as of PR #5, where a passing check moved `current_phase` unconditionally. All violate
INV3 `EntrySound`; all were reproduced against the real CLI or are covered by
`test/phase-gates.test.js`. Fixed by `integrity.autoAdvance`, which applies
the target phase's gate to automatic transitions.

1. **Dafny verify skips TLA+** (`dafny.js` `runVerify`).
   `StartCheck(dafny)` → `FinishCheck(dafny, verified)` with
   `status.tla = pending` → `phase = dafny-build`, `entry = unchecked`.
   Reproduced: `rd-flow gate demo dafny-build` reported `ok: false` while
   `current_phase: dafny-build`.
   Since the contract is derived from the model, `dafny verify` also refuses
   to run before the TLA+ check has passed.
2. **Model edited while TLC runs** (`tla.js` `runCheck`).
   `StartCheck(tla)` at c0 → `Edit(tla)` to c1 → `FinishCheck(tla, passed)`
   → `phase = dafny-refine` although the recorded hash (c0) is already stale.
3. **Forced build carries the spec into implement** (`dafny.js` `runBuild`).
   `StartBuild` with `--force` (TLA+ / Dafny pending) → `FinishCheck(build,
   built)` → `phase = implement`. The override was recorded for
   `dafny-build`, not for `implement`.

4. **Build of an outdated spec.dfy reaches implement** (D1, found during the
   Dafny proof, then reproduced here). With the own-freshness conjunct
   removed, TLC violates `AutoAdvanceOwnFresh` in 8 steps: TLC passes →
   `StartBuild` on dfy c1 → `Edit(dfy)` to c0 → `dafny verify` passes on c0
   → build finishes with snapshot c1 → `phase = implement` although the
   build output is stale.
5. **Re-running an upstream check moves the phase backwards** (D2, found by
   running `rd-flow tla check phase-gates` while this spec sat in
   `implement`: it dropped to `dafny-refine`). Guarded by
   `AutoAdvanceNeverRegresses`.

