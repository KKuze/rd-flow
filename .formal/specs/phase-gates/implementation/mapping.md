# Spec → code mapping — phase-gates

`rd-flow validate phase-gates` resolves both columns: the symbol must occur
in the spec file, and the code location must exist (line within the file).

| Spec artefact | Code location | Notes |
| ------------- | ------------- | ----- |
| `tla/model.tla::Inv` | `test/phase-gates.test.js` | INV3 asserted after each replayed counter-example |
| `tla/model.tla::AutoAdvanceOwnFresh` | `src/services/integrity.js:115` | D1 |
| `tla/model.tla::AutoAdvanceNeverRegresses` | `src/services/integrity.js:115` | D2 |
| `dafny/spec.dfy::InterpretTlc` | `src/services/tla.js:121` | conformance: all kinds × exit codes × completion |
| `dafny/spec.dfy::InterpretDafnyVerify` | `src/services/dafny.js:167` | conformance |
| `dafny/spec.dfy::InterpretDafnyBuild` | `src/services/dafny.js:194` | conformance |
| `dafny/spec.dfy::Passing` | `src/services/integrity.js:27` | `PASSING` |
| `dafny/spec.dfy::Gate` | `src/services/integrity.js:34` | `GATES` |
| `dafny/spec.dfy::Fresh` | `src/services/integrity.js:61` | `freshness` (passing && !stale) |
| `dafny/spec.dfy::GateOpen` | `src/services/integrity.js:79` | `evaluateGate`, conformance on real files |
| `dafny/spec.dfy::Enter` | `src/services/integrity.js:93` | `enforceGate` + `recordOverride` |
| `dafny/spec.dfy::StartBuild` | `src/services/dafny.js:110` | `runBuild` gate at start |
| `dafny/spec.dfy::AutoAdvance` | `src/services/integrity.js:115` | conformance incl. D1, D2, C1 |
| `dafny/spec.dfy::Finish` | `src/services/tla.js:52` | `runCheck`: hash before run, verdict, autoAdvance |
| `dafny/spec.dfy::Finish` | `src/services/dafny.js:68` | `runVerify` |
| `dafny/spec.dfy::ValidateSpec` | `src/services/validate.js:101` | `checkGates` |
| `dafny/spec.dfy::Rank` | `src/workflow/phases.js:5` | `PHASE_ORDER` |
| `dafny/spec.dfy::Edit` | `src/services/integrity.js:53` | `inputsHash` content-addresses inputs |
| `requirements.md::Q1` | `src/utils/lock.js:20` | atomic manifest updates the model assumes |
