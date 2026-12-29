# Spec → code mapping — phase-gates

`rd-flow validate phase-gates` resolves both columns: the symbol must occur
in the spec file, and the symbol after the code file in that file.

| Spec artefact | Code location | Notes |
| ------------- | ------------- | ----- |
| `tla/model.tla::Inv` | `test/phase-gates.test.js::assertEntrySound` | INV3 asserted after each replayed counter-example |
| `tla/model.tla::AutoAdvanceOwnFresh` | `src/services/integrity.js::autoAdvance` | D1 |
| `tla/model.tla::AutoAdvanceNeverRegresses` | `src/services/integrity.js::autoAdvance` | D2 |
| `dafny/spec.dfy::Start` | `src/services/manifest.js::initialManifest` | every check pending, nothing hashed |
| `dafny/spec.dfy::Edit` | `src/services/integrity.js::inputsHash` | content-addresses inputs |
| `requirements.md::F1` | `src/services/provenance.js::madeWith` | the tools count as part of what they read |
| `tla/model.tla::OpenQuestionCloses` | `src/services/integrity.js::evaluateGate` | INV5; `test/questions.test.js` |
| `tla/model.tla::NoEntryWhileAsking` | `src/services/integrity.js::enforceGate` | INV5, also with `--force`; `autoAdvance` for automatic transitions |
| `tla/model.tla::AnswerNeedsNewCheck` | `src/services/integrity.js::answeredQuestions` | INV6; `test/questions.test.js` |
| `dafny/spec.dfy::Ask` | `src/services/questions.js::add` | conformance |
| `dafny/spec.dfy::Settle` | `src/services/questions.js::settle` | `answer` and `withdraw`; conformance |
| `dafny/spec.dfy::StartCheck` | `src/services/tla.js::runCheck` | hash before the run |
| `dafny/spec.dfy::StartCheck` | `src/services/dafny.js::verifyAgainstModel` | hash before the run |
| `dafny/spec.dfy::StartBuild` | `src/services/dafny.js::runBuild` | gate at start |
| `dafny/spec.dfy::FinishCheck` | `src/services/tla.js::runCheck` | verdict recorded, then `autoAdvance` |
| `dafny/spec.dfy::FinishCheck` | `src/services/dafny.js::runVerify` | also `runBuild` |
| `dafny/spec.dfy::Enter` | `src/services/workflow.js::advance` |  |
| `dafny/spec.dfy::Enter` | `src/services/implementation.js::scaffold` | also in tla.js and dafny.js |
| `dafny/spec.dfy::Validate` | `src/services/validate.js::runValidate` | gate part in `checkGates` |
| `dafny/gates.dfy::InterpretTlc` | `src/services/tla.js::interpretTlc` | conformance: all kinds × exit codes × completion × tally × properties × actions that never happened |
| `dafny/gates.dfy::InterpretDafnyVerify` | `src/services/dafny.js::interpretDafnyVerify` | conformance |
| `dafny/gates.dfy::InterpretDafnyBuild` | `src/services/dafny.js::interpretDafnyBuild` | conformance |
| `dafny/gates.dfy::Passing` | `src/services/integrity.js::PASSING` |  |
| `dafny/gates.dfy::CurrentInput` | `src/services/integrity.js::origin` | `checkInputs`, conformance on real files |
| `dafny/gates.dfy::Gate` | `src/services/integrity.js::GATES` |  |
| `dafny/gates.dfy::Fresh` | `src/services/integrity.js::freshness` | passing && !stale |
| `dafny/gates.dfy::GateOpen` | `src/services/integrity.js::evaluateGate` | conformance on real files |
| `dafny/gates.dfy::Enter` | `src/services/integrity.js::enforceGate` | and `recordOverride` |
| `dafny/gates.dfy::ValidateSpec` | `src/services/validate.js::checkGates` | conformance on real files; which rows use a build: `buildsUsed`, tested |
| `dafny/gates.dfy::AutoAdvance` | `src/services/integrity.js::autoAdvance` | conformance incl. D1, D2, C1 |
| `dafny/gates.dfy::Rank` | `src/workflow/phases.js::PHASE_ORDER` |  |
| `requirements.md::NF3` | `src/utils/lock.js::withFileLock` | atomic manifest updates the model assumes |
