# Validation Report — phase-gates

- Status: **passed**
- Last run: 2026-12-28T16:55:07.116Z
- Summary: 25 mapping row(s) verified

## Blockers
- (none)

## Notes
- (none)

## Mapping
| Spec artefact | Code location | Artefact | Code |
| ------------- | ------------- | -------- | ---- |
| `tla/model.tla::Inv` | `test/phase-gates.test.js` | ok | ok |
| `tla/model.tla::AutoAdvanceOwnFresh` | `src/services/integrity.js:138` | ok | ok |
| `tla/model.tla::AutoAdvanceNeverRegresses` | `src/services/integrity.js:138` | ok | ok |
| `dafny/spec.dfy::Start` | `src/services/manifest.js:31` | ok | ok |
| `dafny/spec.dfy::Edit` | `src/services/integrity.js:71` | ok | ok |
| `dafny/spec.dfy::StartCheck` | `src/services/tla.js:55` | ok | ok |
| `dafny/spec.dfy::StartCheck` | `src/services/dafny.js:122` | ok | ok |
| `dafny/spec.dfy::StartBuild` | `src/services/dafny.js:167` | ok | ok |
| `dafny/spec.dfy::FinishCheck` | `src/services/tla.js:55` | ok | ok |
| `dafny/spec.dfy::FinishCheck` | `src/services/dafny.js:80` | ok | ok |
| `dafny/spec.dfy::Enter` | `src/services/workflow.js` | ok | ok |
| `dafny/spec.dfy::Enter` | `src/services/implementation.js` | ok | ok |
| `dafny/spec.dfy::Validate` | `src/services/validate.js:25` | ok | ok |
| `dafny/gates.dfy::InterpretTlc` | `src/services/tla.js:129` | ok | ok |
| `dafny/gates.dfy::InterpretDafnyVerify` | `src/services/dafny.js:224` | ok | ok |
| `dafny/gates.dfy::InterpretDafnyBuild` | `src/services/dafny.js:251` | ok | ok |
| `dafny/gates.dfy::Passing` | `src/services/integrity.js:45` | ok | ok |
| `dafny/gates.dfy::CurrentInput` | `src/services/integrity.js:21` | ok | ok |
| `dafny/gates.dfy::Gate` | `src/services/integrity.js:52` | ok | ok |
| `dafny/gates.dfy::Fresh` | `src/services/integrity.js:79` | ok | ok |
| `dafny/gates.dfy::GateOpen` | `src/services/integrity.js:97` | ok | ok |
| `dafny/gates.dfy::Enter` | `src/services/integrity.js:113` | ok | ok |
| `dafny/gates.dfy::AutoAdvance` | `src/services/integrity.js:138` | ok | ok |
| `dafny/gates.dfy::Rank` | `src/workflow/phases.js:5` | ok | ok |
| `requirements.md::Q1` | `src/utils/lock.js:20` | ok | ok |
