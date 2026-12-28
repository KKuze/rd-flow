# Spec → code mapping — phase-gates

`rd-flow validate phase-gates` resolves both columns: the symbol must occur
in the spec file, and the code location must exist (line within the file).

| Spec artefact | Code location | Notes |
| ------------- | ------------- | ----- |
| `tla/model.tla::Inv` | `test/phase-gates.test.js` | INV3 asserted after each replayed counter-example |
| `tla/model.tla::AutoAdvanceOwnFresh` | `src/services/integrity.js:138` | D1 |
| `tla/model.tla::AutoAdvanceNeverRegresses` | `src/services/integrity.js:138` | D2 |
| `dafny/spec.dfy::Start` | `src/services/manifest.js:31` | `initialManifest`: every check pending, nothing hashed |
| `dafny/spec.dfy::Edit` | `src/services/integrity.js:71` | `inputsHash` content-addresses inputs |
| `dafny/spec.dfy::StartCheck` | `src/services/tla.js:55` | `runCheck`: hash before the run |
| `dafny/spec.dfy::StartCheck` | `src/services/dafny.js:122` | `verifyAgainstModel`: hash before the run |
| `dafny/spec.dfy::StartBuild` | `src/services/dafny.js:167` | `runBuild` gate at start |
| `dafny/spec.dfy::FinishCheck` | `src/services/tla.js:55` | `runCheck`: verdict recorded, then `autoAdvance` |
| `dafny/spec.dfy::FinishCheck` | `src/services/dafny.js:80` | `runVerify`, and `runBuild` below |
| `dafny/spec.dfy::Enter` | `src/services/workflow.js` | `advance` |
| `dafny/spec.dfy::Enter` | `src/services/implementation.js` | `scaffold`; also in tla.js and dafny.js |
| `dafny/spec.dfy::Validate` | `src/services/validate.js:25` | `runValidate`; gate part in `checkGates` |
| `dafny/gates.dfy::InterpretTlc` | `src/services/tla.js:127` | conformance: all kinds × exit codes × completion × tally × properties |
| `dafny/gates.dfy::InterpretDafnyVerify` | `src/services/dafny.js:224` | conformance |
| `dafny/gates.dfy::InterpretDafnyBuild` | `src/services/dafny.js:251` | conformance |
| `dafny/gates.dfy::Passing` | `src/services/integrity.js:45` | `PASSING` |
| `dafny/gates.dfy::CurrentInput` | `src/services/integrity.js:21` | `checkInputs`, conformance on real files |
| `dafny/gates.dfy::Gate` | `src/services/integrity.js:52` | `GATES` |
| `dafny/gates.dfy::Fresh` | `src/services/integrity.js:79` | `freshness` (passing && !stale) |
| `dafny/gates.dfy::GateOpen` | `src/services/integrity.js:97` | `evaluateGate`, conformance on real files |
| `dafny/gates.dfy::Enter` | `src/services/integrity.js:113` | `enforceGate` + `recordOverride` |
| `dafny/gates.dfy::AutoAdvance` | `src/services/integrity.js:138` | conformance incl. D1, D2, C1 |
| `dafny/gates.dfy::Rank` | `src/workflow/phases.js:5` | `PHASE_ORDER` |
| `requirements.md::Q1` | `src/utils/lock.js:20` | atomic manifest updates the model assumes |
