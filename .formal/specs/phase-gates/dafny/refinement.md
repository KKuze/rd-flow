# Refinement notes — phase-gates

A prose companion to `spec.dfy`. The Dafny file refines `tla/model.tla`
into the *pure decision logic* rd-flow runs; it is compiled to JS and
checked against the hand-written code by `test/conformance/phase-gates.test.js`.

## Abstract → concrete mapping

| TLA+ variable / action   | Dafny construct                               | Notes |
| ------------------------ | --------------------------------------------- | ----- |
| `content[f]`             | `State.tlaInput`, `State.dfyInput` (`Hash`)   | Content-addressed: `Hash` = content identity, as in the model. |
| `status[c]`, `hash[c]`   | `CheckRecord(status, inputsHash)`             | All 8 statuses; the model's `failed` class is split into `Failed / Error / Timeout`. |
| `examined[c]` (ghost)    | `Finish(..., snapshot)` + lemma `FinishCreditsOnlyExaminedContent` | The ghost is replaced by a two-state lemma. |
| `running[c]`             | `snapshot` parameter of `Finish`              | Any snapshot value is allowed, so interleaved edits are covered without modelling the in-flight run. |
| `phase`                  | `State.phase` (all 9 phases)                  | The model's `tla-model` stood for every ungated phase. |
| `entry` (ghost)          | lemmas `EnterSound`, `StartBuildSound`, `FinishSound`, `ValidateSound` | INV3 becomes properties of each phase-setting transition. |
| *(overrides via `entry = "forced"`)* | `State.overrides: seq<Phase>`     | Matches `manifest.overrides`. |
| `Edit(f)`                | `Edit`                                        | |
| `StartCheck(c)`          | — (no manifest change; the snapshot is taken) | |
| `StartBuild`             | `StartBuild(s, force)`                        | |
| `FinishCheck(c)`         | `Finish` → `AutoAdvance`                      | |
| `Enter(p)`               | `Enter(s, p, force)`                          | |
| `Validate`               | `ValidateSpec`                                | Gate part only; artefact and mapping checks are file-system work, not modelled. |
| verdicts (nondeterministic) | `InterpretTlc`, `InterpretDafnyVerify`, `InterpretDafnyBuild` | Refine the model's free choice of verdict into the functions that compute it. |

## Invariant preservation

| Property | Discharged by |
| -------- | ------------- |
| INV1 `NoCreditForUnseenContent` | `FinishCreditsOnlyExaminedContent`, `EditInvalidates` |
| INV2 `NonPassingNeverOpens` | `NonPassingNeverOpens`, `CheckSatisfiedIsFresh` |
| INV3 `EntrySound` | `EnterSound`, `StartBuildSound`, `FinishSound`, `ValidateSound`, `EditKeepsPhase` |
| CE2 (edited mid-run) | `StaleSnapshotNeverAdvances` |
| F3 (gate contents) | `GateRequirements`, `UngatedAlwaysOpen` |
| D1 `AutoAdvanceOwnFresh` | `FinishSound` (`Fresh(s', c)` conjunct), `StaleSnapshotNeverAdvances` |
| D2 `AutoAdvanceNeverRegresses` | `FinishNeverRegresses` |
| Verdict soundness | `TlcPassedOnlyOnCompletedCheck`, `TlcViolationIsFailedNotError`, `DafnyVerifiedOnlyWithZeroErrors`, `DafnyBuiltOnlyWithOutput`, `MissingToolNeverPasses` |

No `assume` and no `{:axiom}`. `dafny verify`: 24 verified, 0 errors.

## Findings made during refinement

- **D1 — a build of an outdated `spec.dfy` could still advance to
  `implement`.** Surfaced while proving `StaleSnapshotNeverAdvances`: the
  lemma is false for `Build`, because `implement` does not gate on the
  optional build. A build started on spec v0 that finished after v1 was
  verified moved the spec to `implement` with "consume out/" as next
  action. Fix: `AutoAdvance` also requires the finishing check to be
  fresh. TLA+ model updated first (rule 4 of `dafny-refinement.md`), with
  action property `AutoAdvanceOwnFresh`; TLC finds an 8-step trace
  without the fix.
- **D2 — re-running an upstream check moved the phase backwards.** Found
  when re-running TLC on this very spec while it sat in `implement`: the
  spec dropped to `dafny-refine` with "run dafny scaffold" as next action.
  Fix: automatic transitions are forward-only. TLA+ property
  `AutoAdvanceNeverRegresses`, Dafny lemma `FinishNeverRegresses`.
- **C1 — JS `autoAdvance` accepted a check that never ran.** Found by the
  conformance test: JS tested "not stale", the spec says "fresh"; they
  differ for `pending`. Not reachable from today's callers, but the code
  now says what the spec says.

## Mutation check

Each mutant below was applied to `spec.dfy` and `dafny verify` re-run; all
are rejected (at least one proof obligation fails):

| Mutant | Effect |
| ------ | ------ |
| auto-advance without own-freshness (pre-D1) | 2 errors |
| unconditional auto-advance (pre-PR #6) | 6 errors |
| staleness never detected | 1 error |
| TLC exit 0 trusted without the completion line | 1 error |
| Dafny tally errors ignored | 1 error |
| `implement` gate forgets Dafny | 2 errors (after adding `GateRequirements`; initially survived) |
| `dafny-refine` gate emptied | 2 errors |
| `--force` without recording the override | 1 error |
| auto-advance not forward-only (pre-D2) | rejected by `FinishNeverRegresses` |

## Open obligations

- None in Dafny. Not covered by this spec: the artefact/mapping half of
  `validate`, report rendering, the installer, and the manifest lock
  (`src/utils/lock.js`, exercised by a multi-process stress test instead).
