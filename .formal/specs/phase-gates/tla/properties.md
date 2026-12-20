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
- `Inv` — conjunction of the above; the only invariant in `model.cfg`.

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
- Result (`AutoAdvanceGated = TRUE`): 5,517,184 states generated,
  367,416 distinct, no error.

## Counter-example bank

All three found with `AutoAdvanceGated = FALSE`, i.e. the code as of PR #5,
where a passing check moved `current_phase` unconditionally. All violate
INV3 `EntrySound`; all were reproduced against the real CLI or are covered by
`test/phase-gates.test.js`. Fixed by `integrity.autoAdvance`, which applies
the target phase's gate to automatic transitions.

1. **Dafny verify skips TLA+** (`dafny.js` `runVerify`).
   `StartCheck(dafny)` → `FinishCheck(dafny, verified)` with
   `status.tla = pending` → `phase = dafny-build`, `entry = unchecked`.
   Reproduced: `rd-flow gate demo dafny-build` reported `ok: false` while
   `current_phase: dafny-build`.
2. **Model edited while TLC runs** (`tla.js` `runCheck`).
   `StartCheck(tla)` at c0 → `Edit(tla)` to c1 → `FinishCheck(tla, passed)`
   → `phase = dafny-refine` although the recorded hash (c0) is already stale.
3. **Forced build carries the spec into implement** (`dafny.js` `runBuild`).
   `StartBuild` with `--force` (TLA+ / Dafny pending) → `FinishCheck(build,
   built)` → `phase = implement`. The override was recorded for
   `dafny-build`, not for `implement`.
