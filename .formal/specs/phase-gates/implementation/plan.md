# Implementation plan — phase-gates

The code predates this spec (it is rd-flow itself), so the plan records how
the existing implementation realises the verified spec and what changed to
make it conform.

## Components

| Component | Realises |
| --------- | -------- |
| `src/services/tla.js` `interpretTlc` | `InterpretTlc` |
| `src/services/dafny.js` `interpretDafnyVerify`, `interpretDafnyBuild` | `InterpretDafnyVerify`, `InterpretDafnyBuild` |
| `src/services/integrity.js` `inputsHash`, `origin`, `freshness`; `provenance.js` | `Fresh` / `Stale` over content hashes (F1, F2) |
| `src/services/integrity.js` `GATES`, `evaluateGate` | `Gate`, `GateOpen` (F3) |
| `src/services/integrity.js` `enforceGate`, `recordOverride` | `Enter`, `StartBuild` (F4) |
| `src/services/integrity.js` `autoAdvance` | `AutoAdvance` (F5, D1, D2) |
| `tla.js` `runCheck`, `dafny.js` `runVerify` / `runBuild` | `Finish` (hash at start, verdict, auto-advance) |
| `workflow.js` `advance`, `dafny.js` / `implementation.js` `scaffold` | `Enter` |
| `validate.js` `runValidate` / `checkGates` | `ValidateSpec` (F6) |
| `integrity.js` `tlaSources`, `dafnySources` | `CurrentInput` (F1) |
| `integrity.js` `enforceGate` refusing `validate` | `Enter(_, Validate, _)` (F7) |
| `src/services/questions.js` `add`, `answer`, `withdraw` | `Ask`, `Settle` (F8, F9) |
| `src/services/integrity.js` `openQuestions` | `State.openQuestions` (F8) |
| `src/utils/lock.js`, `status.js` `updateManifest` | the model's assumption that each manifest update is atomic |

## Changes made to conform

1. `autoAdvance` requires the finishing check to be fresh (D1).
2. `autoAdvance` is forward-only (D2).
3. `autoAdvance` uses "fresh", not "not stale", for the finishing check (C1).
4. Lock: stale-lock breaking and release only remove the lock that was
   judged, via rename-aside-and-compare (found by the lock stress test while
   doing this work: 34/40 updates survived before the fix).

5. `dafny verify` depends on the TLA+ files too, and nothing but `validate`
   enters the `validate` phase (F1, F7).
6. An open question about the requirements closes every gate (F8), also for
   `--force`.
7. An answer makes earlier TLA+ results stale (F9), and so does a change of
   the tools (F1).
8. `validate` looks at the build only where mapped code comes from it, and then
   it has to be fresh (F6). Before, a failed build nobody used blocked for
   good, and a stale one that was used did not.
9. A TLC run in which an action never happens fails (F1).
10. The scaffolds move the phase forward only (F4).

## Test strategy

- **Conformance (spec ≡ code)**: `test/conformance/`
  loads the Dafny-compiled JS and compares it with the real functions over
  a complete finite input space: every run kind × 19 exit codes × output
  variants for the interpreters; 32,400 manifests on real files × 9 phases
  for `evaluateGate`; the same × force for `enforceGate`; × 5 current phases
  × 3 checks for `autoAdvance`; × used or not for the build in `validate`; all of them with and without open questions. It also fails if `out/js` is stale relative
  to the Dafny files (rd-flow's own staleness check).
- **Counter-example replays (TLA+ → tests)**: `test/phase-gates.test.js`
  replays CE1–CE3, D1 and D2 against the real services, asserting INV3.
- **INV5, INV6**: `test/questions.test.js`, and `Ask` / `Settle` in the conformance
  test.
- **INV1 / INV2 behaviour**: `test/integrity.test.js` (staleness, skipped
  never opens a gate, timeouts).
- **Atomic updates**: `test/manifest.test.js` — 16 processes × 8 updates, no loss.

## Risks / deferred items

- The conformance suite takes ~5 min, so it runs as
  `npm run test:conformance` (and in `npm run test:all`), not in `npm test`.
- Residual window in lock stale-breaking (documented in `lock.js`).
- `validate`'s artefact/mapping checks are tested, not proven.
