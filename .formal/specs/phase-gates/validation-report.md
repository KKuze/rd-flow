# Validation Report — phase-gates

- Status: **passed**
- Last run: 2026-12-29T18:17:12.531Z
- Summary: 32 mapping row(s) verified

## Blockers
- (none)

## Notes
- No row of mapping.md cites the output of the Dafny build for 'js'
- No question was asked about the requirements; rd-flow cannot tell whether one was missed

## Mapping
| Spec artefact | Code location | Artefact | Code |
| ------------- | ------------- | -------- | ---- |
| `tla/model.tla::Inv` | `test/phase-gates.test.js::assertEntrySound` | ok | ok |
| `tla/model.tla::AutoAdvanceOwnFresh` | `src/services/integrity.js::autoAdvance` | ok | ok |
| `tla/model.tla::AutoAdvanceNeverRegresses` | `src/services/integrity.js::autoAdvance` | ok | ok |
| `dafny/spec.dfy::Start` | `src/services/manifest.js::initialManifest` | ok | ok |
| `dafny/spec.dfy::Edit` | `src/services/integrity.js::inputsHash` | ok | ok |
| `requirements.md::F1` | `src/services/provenance.js::madeWith` | ok | ok |
| `tla/model.tla::OpenQuestionCloses` | `src/services/integrity.js::evaluateGate` | ok | ok |
| `tla/model.tla::NoEntryWhileAsking` | `src/services/integrity.js::enforceGate` | ok | ok |
| `tla/model.tla::AnswerNeedsNewCheck` | `src/services/integrity.js::answeredQuestions` | ok | ok |
| `dafny/spec.dfy::Ask` | `src/services/questions.js::add` | ok | ok |
| `dafny/spec.dfy::Settle` | `src/services/questions.js::settle` | ok | ok |
| `dafny/spec.dfy::StartCheck` | `src/services/tla.js::runCheck` | ok | ok |
| `dafny/spec.dfy::StartCheck` | `src/services/dafny.js::verifyAgainstModel` | ok | ok |
| `dafny/spec.dfy::StartBuild` | `src/services/dafny.js::runBuild` | ok | ok |
| `dafny/spec.dfy::FinishCheck` | `src/services/tla.js::runCheck` | ok | ok |
| `dafny/spec.dfy::FinishCheck` | `src/services/dafny.js::runVerify` | ok | ok |
| `dafny/spec.dfy::Enter` | `src/services/workflow.js::advance` | ok | ok |
| `dafny/spec.dfy::Enter` | `src/services/implementation.js::scaffold` | ok | ok |
| `dafny/spec.dfy::Validate` | `src/services/validate.js::runValidate` | ok | ok |
| `dafny/gates.dfy::InterpretTlc` | `src/services/tla.js::interpretTlc` | ok | ok |
| `dafny/gates.dfy::InterpretDafnyVerify` | `src/services/dafny.js::interpretDafnyVerify` | ok | ok |
| `dafny/gates.dfy::InterpretDafnyBuild` | `src/services/dafny.js::interpretDafnyBuild` | ok | ok |
| `dafny/gates.dfy::Passing` | `src/services/integrity.js::PASSING` | ok | ok |
| `dafny/gates.dfy::CurrentInput` | `src/services/integrity.js::origin` | ok | ok |
| `dafny/gates.dfy::Gate` | `src/services/integrity.js::GATES` | ok | ok |
| `dafny/gates.dfy::Fresh` | `src/services/integrity.js::freshness` | ok | ok |
| `dafny/gates.dfy::GateOpen` | `src/services/integrity.js::evaluateGate` | ok | ok |
| `dafny/gates.dfy::Enter` | `src/services/integrity.js::enforceGate` | ok | ok |
| `dafny/gates.dfy::ValidateSpec` | `src/services/validate.js::checkGates` | ok | ok |
| `dafny/gates.dfy::AutoAdvance` | `src/services/integrity.js::autoAdvance` | ok | ok |
| `dafny/gates.dfy::Rank` | `src/workflow/phases.js::PHASE_ORDER` | ok | ok |
| `requirements.md::NF3` | `src/utils/lock.js::withFileLock` | ok | ok |
