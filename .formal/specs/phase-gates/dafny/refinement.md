# Refinement notes — phase-gates

A prose companion to the Dafny files:

- `model.dfy`, `contract.dfy` — derived from `tla/model.tla`; not edited.
- `gates.dfy` — the *pure decision logic* rd-flow runs, with its own types and
  lemmas. It is compiled to JS and compared with the hand-written code by
  `test/conformance/phase-gates.test.js`.
- `spec.dfy` — implements the contract by calling `gates.dfy`. This is what
  ties the functions the JavaScript is compared with to the TLA+ model.

## Representation

| TLA+ variable / action   | `gates.dfy`                                   | Notes |
| ------------------------ | --------------------------------------------- | ----- |
| `content[f]`             | `State.tlaInput`, `State.dfyInput`            | |
| `Snapshot(content, c)`   | `CurrentInput` (`Hash`)                       | Content-addressed: equal iff the files `c` reads are equal. |
| `status[c]`, `hash[c]`   | `CheckRecord(status, inputsHash)`             | All 8 statuses; the model's `failed` class is split into `Failed / Error / Timeout`. |
| `examined[c]` (ghost)    | `Finish(..., snapshot)` + lemma `FinishCreditsOnlyExaminedContent` | |
| `running[c]`             | `snapshot` parameter of `Finish`              | Any snapshot is allowed, so edits during a run are covered. |
| `phase`                  | `State.phase` (all 9 phases)                  | The model's `tla-model` stands for every ungated phase. |
| `Outdated` in `hash`, `running` | `Hash.answers` differs from `State.answers` | The model marks what TLC read before an answer; `gates.dfy` and the manifest count the answers. |
| `asking`                 | `State.openQuestions > 0`                     | The model does not count the open questions; `gates.dfy` and the manifest do. |
| `entry` (ghost)          | `overrides` and the lemmas `EnterSound`, `StartBuildSound`, `FinishSound`, `ValidateSound` | |

`Abs` in `spec.dfy` turns a model state into a `gates.dfy` state.
`FreshAgrees`, `GateAgrees` and `MoveAgrees` prove that both sides mean the
same by *fresh*, *gate open* and *a finished check moves the phase on*.

| Operation | Taken by |
| --------- | -------- |
| `Edit`, `StartCheck` | written out: they only change a file or take a snapshot |
| `StartBuild` | `StartBuild(s, force)` decides, with `--force`; the snapshot is written out |
| `Ask`, `Settle(left, answered)` | `Ask`, `Settle`, for a count that agrees with `asking` and `left` |
| `FinishCheck(c, v)` | `Finish` → `AutoAdvance`, for every verdict `v` |
| `Enter(p)`  | `Enter(s, p, force)`; the model's step is the one with `--force` |
| `Validate(uses)`  | `ValidateSpec(s, usesBuild)`; gate part only, artefact and mapping checks are file-system work and not modelled |

Each operation also refuses exactly where the model has no step: a check that
is already running, a verdict the check cannot give, `validate` as a target of
`Enter`, an open question for `Enter` into a gated phase and for `StartBuild`, a closed
gate, or a build that is used and not fresh, for `Validate` (decided by
`ValidateSpec`).

Not in the contract, because the model leaves verdicts free: `InterpretTlc`,
`InterpretDafnyVerify`, `InterpretDafnyBuild`, which compute them. They have
their own lemmas. A `dafny verify` verdict also needs a fresh TLA+ check,
clean sources and a contract that agrees with TLC; that is tested
(`test/phase-gates.test.js`, `test/integrity.test.js`), not proved.

## Invariant preservation

| Property | Discharged by |
| -------- | ------------- |
| INV1 `NoCreditForUnseenContent` | `FinishCreditsOnlyExaminedContent`, `EditInvalidates` |
| INV2 `NonPassingNeverOpens` | `NonPassingNeverOpens`, `CheckSatisfiedIsFresh` |
| INV3 `EntrySound` | `EnterSound`, `StartBuildSound`, `FinishSound`, `ValidateSound`, `EditKeepsPhase` |
| INV4 `ClosedOnlyByValidate` | `EnterSound` (`Enter(s, Validate, force).None?`) |
| INV5 `OpenQuestionCloses` | `OpenQuestionCloses` |
| INV5 `NoEntryWhileAsking` | `OpenQuestionNeverAdvances`, `OpenQuestionCloses` |
| INV6 `AnswerNeedsNewCheck` | `AnswerNeedsNewCheck`, `AnswersOnlyGrow` |
| CE2 (edited mid-run) | `StaleSnapshotNeverAdvances` |
| F1 (what a Dafny result depends on) | `DafnyDependsOnBothInputs` |
| F6 (what a build matters for) | `ValidateSound`, `UnusedBuildNeverBlocks` |
| F3 (gate contents) | `GateRequirements`, `UngatedAlwaysOpen` |
| D1 `AutoAdvanceOwnFresh` | `FinishSound` (`Fresh(s', c)` conjunct), `StaleSnapshotNeverAdvances` |
| D2 `AutoAdvanceNeverRegresses` | `FinishNeverRegresses` |
| Verdict soundness | `TlcPassedOnlyOnCompletedCheck`, `TlcViolationIsFailedNotError`, `DafnyVerifiedOnlyWithZeroErrors`, `DafnyBuiltOnlyWithOutput`, `MissingToolNeverPasses` |

These lemmas are about `gates.dfy` on its own. That the invariants hold in the
model is checked by TLC, for the constants in `model.cfg`.

`dafny verify`: 129 verified, 0 errors.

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

Each mutant below was applied to what is now `gates.dfy` (before the contract
was derived from the model) and `dafny verify` re-run; all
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
| `--force` passes an open question, in `Enter` or in `StartBuild` (current files) | rejected by `OpenQuestionCloses` and `spec.dfy` |
| answers not counted, or not part of what a TLA+ run records (current files) | rejected by `AnswerNeedsNewCheck` |
| `ValidateSpec` ignores a used build, or requires one that is not used (current files) | rejected by `ValidateSound` / `UnusedBuildNeverBlocks` and `spec.dfy` |
| TLC passes although an action never happened (current files) | rejected by `TlcPassedOnlyOnCompletedCheck` |
| gate ignores open questions (added with F8, on the current files) | rejected by `GateAgrees` |

## Open obligations

- None in Dafny. Not covered by this spec: the artefact/mapping half of
  `validate`, including whether answers are cited and documents filled in, what a
  question must contain, how tool versions are found out, report rendering, the installer, and the manifest lock
  (`src/utils/lock.js`, exercised by a multi-process stress test instead).
