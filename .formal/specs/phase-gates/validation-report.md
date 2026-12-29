# Validation Report — phase-gates

- Status: **passed**
- Last run: 2026-12-29T10:12:02.371Z
- Summary: 29 mapping row(s) verified

## Blockers
- (none)

## Notes
- No question was asked about the requirements; rd-flow cannot tell whether one was missed

## Mapping
| Spec artefact | Code location | Artefact | Code |
| ------------- | ------------- | -------- | ---- |
| `tla/model.tla::Inv` | `test/phase-gates.test.js` | ok | ok |
| `tla/model.tla::AutoAdvanceOwnFresh` | `src/services/integrity.js:148` | ok | ok |
| `tla/model.tla::AutoAdvanceNeverRegresses` | `src/services/integrity.js:148` | ok | ok |
| `dafny/spec.dfy::Start` | `src/services/manifest.js:34` | ok | ok |
| `dafny/spec.dfy::Edit` | `src/services/integrity.js:74` | ok | ok |
| `tla/model.tla::OpenQuestionCloses` | `src/services/integrity.js:105` | ok | ok |
| `tla/model.tla::NoEntryWhileAsking` | `src/services/integrity.js:148` | ok | ok |
| `dafny/spec.dfy::Ask` | `src/services/questions.js:20` | ok | ok |
| `dafny/spec.dfy::Settle` | `src/services/questions.js:50` | ok | ok |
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
| `dafny/gates.dfy::Passing` | `src/services/integrity.js:48` | ok | ok |
| `dafny/gates.dfy::CurrentInput` | `src/services/integrity.js:24` | ok | ok |
| `dafny/gates.dfy::Gate` | `src/services/integrity.js:55` | ok | ok |
| `dafny/gates.dfy::Fresh` | `src/services/integrity.js:82` | ok | ok |
| `dafny/gates.dfy::GateOpen` | `src/services/integrity.js:105` | ok | ok |
| `dafny/gates.dfy::Enter` | `src/services/integrity.js:123` | ok | ok |
| `dafny/gates.dfy::AutoAdvance` | `src/services/integrity.js:148` | ok | ok |
| `dafny/gates.dfy::Rank` | `src/workflow/phases.js:5` | ok | ok |
| `requirements.md::Q1` | `src/utils/lock.js:20` | ok | ok |
