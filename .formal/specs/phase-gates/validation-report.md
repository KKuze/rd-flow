# Validation Report — phase-gates

- Status: **passed**
- Last run: 2026-12-28T13:10:28.295Z
- Summary: 19 mapping row(s) verified

## Blockers
- (none)

## Notes
- (none)

## Mapping
| Spec artefact | Code location | Artefact | Code |
| ------------- | ------------- | -------- | ---- |
| `tla/model.tla::Inv` | `test/phase-gates.test.js` | ok | ok |
| `tla/model.tla::AutoAdvanceOwnFresh` | `src/services/integrity.js:115` | ok | ok |
| `tla/model.tla::AutoAdvanceNeverRegresses` | `src/services/integrity.js:115` | ok | ok |
| `dafny/spec.dfy::InterpretTlc` | `src/services/tla.js:121` | ok | ok |
| `dafny/spec.dfy::InterpretDafnyVerify` | `src/services/dafny.js:167` | ok | ok |
| `dafny/spec.dfy::InterpretDafnyBuild` | `src/services/dafny.js:194` | ok | ok |
| `dafny/spec.dfy::Passing` | `src/services/integrity.js:27` | ok | ok |
| `dafny/spec.dfy::Gate` | `src/services/integrity.js:34` | ok | ok |
| `dafny/spec.dfy::Fresh` | `src/services/integrity.js:61` | ok | ok |
| `dafny/spec.dfy::GateOpen` | `src/services/integrity.js:79` | ok | ok |
| `dafny/spec.dfy::Enter` | `src/services/integrity.js:93` | ok | ok |
| `dafny/spec.dfy::StartBuild` | `src/services/dafny.js:110` | ok | ok |
| `dafny/spec.dfy::AutoAdvance` | `src/services/integrity.js:115` | ok | ok |
| `dafny/spec.dfy::Finish` | `src/services/tla.js:52` | ok | ok |
| `dafny/spec.dfy::Finish` | `src/services/dafny.js:68` | ok | ok |
| `dafny/spec.dfy::ValidateSpec` | `src/services/validate.js:101` | ok | ok |
| `dafny/spec.dfy::Rank` | `src/workflow/phases.js:5` | ok | ok |
| `dafny/spec.dfy::Edit` | `src/services/integrity.js:53` | ok | ok |
| `requirements.md::Q1` | `src/utils/lock.js:20` | ok | ok |
