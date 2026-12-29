// The pure decision logic rd-flow actually runs, for `phase-gates`:
//   - verdict interpreters  (src/services/tla.js, src/services/dafny.js)
//   - freshness / gates     (src/services/integrity.js)
//   - open questions       (src/services/questions.js)
//   - every phase transition (tla.js, dafny.js, implementation.js,
//                             workflow.js, validate.js)
//
// spec.dfy proves that these functions take the steps tla/model.tla allows.
// They are compiled (`dafny build --target js`) and checked against the
// hand-written JavaScript over the full input space by
// test/conformance/phase-gates.test.js. See refinement.md for the mapping.

module Gates {

  // ------------------------------------------------------------------ types

  datatype Option<T> = None | Some(value: T)

  datatype Check  = Tla | Dafny | Build
  datatype Status = Pending | Passed | Verified | Built | Failed | Error | Timeout | Skipped
  datatype Phase  = Discovery | Requirements | TlaModel | TlaCheck
                  | DafnyRefine | DafnyProve | DafnyBuild | Implement | Validate

  // Content of the files under tla/, or of the Dafny sources.
  type Content = string

  // What a run was made with; None = what it does not depend on. The files are
  // content-addressed: two hashes are equal iff the content is. `answers`: how
  // many questions had been answered (F9).
  datatype Hash = Hash(tla: Option<Content>, dfy: Option<Content>, answers: Option<nat>)

  // manifest.checks.<c>: verdict + input hash recorded at run *start*.
  datatype CheckRecord = CheckRecord(status: Status, inputsHash: Option<Hash>)

  datatype State = State(
    tlaInput: Content,       // tla/*.tla + *.cfg on disk now
    dfyInput: Content,       // dafny/**/*.dfy on disk now
    tla: CheckRecord,
    dafny: CheckRecord,
    build: CheckRecord,
    phase: Phase,            // manifest.current_phase
    overrides: seq<Phase>,   // manifest.overrides (phase entered with --force)
    openQuestions: nat,      // entries of manifest.questions with status 'open'
    answers: nat             // ... and with status 'answered'
  )

  function Passing(c: Check): Status {
    match c
    case Tla   => Passed
    case Dafny => Verified
    case Build => Built
  }

  function Rec(s: State, c: Check): CheckRecord {
    match c
    case Tla   => s.tla
    case Dafny => s.dafny
    case Build => s.build
  }

  function CurrentInput(s: State, c: Check): Hash {
    match c
    case Tla   => Hash(Some(s.tlaInput), None, Some(s.answers))
    // The contract it proves is derived from the TLA+ model.
    case Dafny => Hash(Some(s.tlaInput), Some(s.dfyInput), None)
    case Build => Hash(None, Some(s.dfyInput), None)
  }

  function SetRec(s: State, c: Check, r: CheckRecord): State {
    match c
    case Tla   => s.(tla := r)
    case Dafny => s.(dafny := r)
    case Build => s.(build := r)
  }

  // ------------------------------------------------------------------ verdicts

  datatype RunKind = Exited | Missing | TimedOut | Errored

  // runProcess() result for TLC. `completed`: output contains
  // "Model checking completed. No error has been found." `tally`: the final
  // "N distinct states found, M states left on queue". `properties`: how many
  // invariants and properties model.cfg names. `idle`: how many actions of
  // Next never happened, None without a coverage report.
  datatype Tally = Tally(distinct: nat, queued: nat)
  datatype TlcRun = TlcRun(kind: RunKind, exitCode: int, completed: bool, tally: Option<Tally>, properties: nat, idle: Option<nat>)

  function InterpretTlc(r: TlcRun): Status {
    match r.kind
    case Missing  => Skipped
    case TimedOut => Timeout
    case Errored  => Error
    case Exited   =>
      if r.exitCode == 0 then 
        (if !r.completed || r.tally.None? || r.tally.value.queued > 0 then Error
         else if r.tally.value.distinct == 0 || r.properties == 0 then Failed
         else if r.idle.None? then Error
         else if r.idle.value > 0 then Failed
         else Passed)
      else if 10 <= r.exitCode <= 14 then Failed
      else Error
  }

  // "Dafny program verifier finished with N verified, M errors"
  datatype Counts = Counts(verified: nat, errors: nat)
  datatype DafnyRun = DafnyRun(kind: RunKind, exitCode: int, counts: Option<Counts>)

  function InterpretDafnyVerify(r: DafnyRun): Status {
    match r.kind
    case Missing  => Skipped
    case TimedOut => Timeout
    case Errored  => Error
    case Exited   =>
      if r.exitCode == 0 then
        (if r.counts.None? then Error
         else if r.counts.value.errors > 0 || r.counts.value.verified == 0 then Failed
         else Verified)
      else if r.exitCode == 4 then Failed
      else Error
  }

  datatype BuildRun = BuildRun(kind: RunKind, exitCode: int, fileCount: nat)

  function InterpretDafnyBuild(r: BuildRun): Status {
    match r.kind
    case Missing  => Skipped
    case TimedOut => Timeout
    case Errored  => Error
    case Exited   =>
      if r.exitCode == 0 then (if r.fileCount == 0 then Error else Built)
      else Failed
  }

  // ------------------------------------------------------------------ freshness & gates

  // F2 as stated in requirements.md.
  predicate Fresh(s: State, c: Check) {
    Rec(s, c).status == Passing(c) && Rec(s, c).inputsHash == Some(CurrentInput(s, c))
  }

  // integrity.freshness(): `stale = ran && recorded !== current`.
  predicate Stale(s: State, c: Check) {
    Rec(s, c).status != Pending && Rec(s, c).inputsHash != Some(CurrentInput(s, c))
  }

  // integrity.evaluateGate(), per required check: passing and not stale.
  predicate CheckSatisfied(s: State, c: Check) {
    Rec(s, c).status == Passing(c) && !Stale(s, c)
  }

  // integrity.GATES.
  function Gate(p: Phase): set<Check> {
    match p
    case DafnyRefine | DafnyProve            => {Tla}
    case DafnyBuild | Implement | Validate   => {Tla, Dafny}
    case _                                    => {}
  }

  predicate GateOpen(s: State, p: Phase) {
    !Waiting(s, p) &&
    (Tla   in Gate(p) ==> CheckSatisfied(s, Tla)) &&
    (Dafny in Gate(p) ==> CheckSatisfied(s, Dafny)) &&
    (Build in Gate(p) ==> CheckSatisfied(s, Build))
  }

  // Workflow order (phases.js PHASE_ORDER).
  function Rank(p: Phase): nat {
    match p
    case Discovery => 0   case Requirements => 1  case TlaModel => 2
    case TlaCheck => 3    case DafnyRefine => 4   case DafnyProve => 5
    case DafnyBuild => 6  case Implement => 7     case Validate => 8
  }

  // Phase a passing check moves to (tla.js / dafny.js).
  function AutoTarget(c: Check): Phase {
    match c
    case Tla   => DafnyRefine
    case Dafny => DafnyBuild
    case Build => Implement
  }

  // ------------------------------------------------------------------ transitions

  // User edits an input file (any time, including mid-run).
  function Edit(s: State, tlaInput: Content, dfyInput: Content): State {
    s.(tlaInput := tlaInput, dfyInput := dfyInput)
  }

  // questions.add / questions.answer (`answered`) and withdraw. None = nothing
  // to settle.
  function Ask(s: State): State {
    s.(openQuestions := s.openQuestions + 1)
  }

  function Settle(s: State, answered: bool): Option<State> {
    if s.openQuestions == 0 then None
    else Some(s.(openQuestions := s.openQuestions - 1, answers := if answered then s.answers + 1 else s.answers))
  }

  // A question that is open and bears on phase `p`. --force does not pass it.
  predicate Waiting(s: State, p: Phase) {
    Gate(p) != {} && s.openQuestions > 0
  }

  // enforceGate + set phase: `tla scaffold`, `dafny scaffold`,
  // `impl scaffold`, `advance <p> [--force]`. None = refused. Never into
  // Validate, not even with --force: only ValidateSpec closes a spec.
  function Enter(s: State, p: Phase, force: bool): Option<State> {
    if p == Validate then None
    else if GateOpen(s, p) then Some(s.(phase := p))
    else if force && !Waiting(s, p) then Some(s.(phase := p, overrides := s.overrides + [p]))
    else None
  }

  // `dafny build [--force]` start: enforceGate("dafny-build"); phase unchanged.
  function StartBuild(s: State, force: bool): Option<State> {
    if GateOpen(s, DafnyBuild) then Some(s)
    else if force && !Waiting(s, DafnyBuild) then Some(s.(overrides := s.overrides + [DafnyBuild]))
    else None
  }

  // integrity.autoAdvance: the target gate must be open *and* the check
  // that just finished must itself be fresh. The second conjunct is implied
  // for tla/dafny (each is in its target's gate) but not for build, whose
  // target `implement` does not gate on the optional build — found while
  // proving StaleSnapshotNeverAdvances (refinement.md, finding D1).
  // Forward only: re-running an upstream check (e.g. TLC while in
  // `implement`) must not pull the spec back (finding D2).
  function AutoAdvance(s: State, c: Check, target: Phase): State {
    if GateOpen(s, target) && Fresh(s, c) && Rank(target) > Rank(s.phase) then s.(phase := target) else s
  }

  // Run of check `c` finishes with `verdict`; `snapshot` is the input hash
  // taken when it *started* (it may differ from the current input if the
  // file was edited mid-run). The verdict is recorded, then the phase may
  // move automatically.
  function Finish(s: State, c: Check, verdict: Status, snapshot: Hash): State {
    var s1 := SetRec(s, c, CheckRecord(verdict, Some(snapshot)));
    if verdict == Passing(c) then AutoAdvance(s1, c, AutoTarget(c)) else s1
  }

  // validate.runValidate (gate part): closes the spec. `usesBuild`: mapping.md
  // cites code under dafny/out/ for the target built last. Only then does the
  // build matter.
  function ValidateSpec(s: State, usesBuild: bool): Option<State> {
    if GateOpen(s, Validate) && (usesBuild ==> CheckSatisfied(s, Build)) then Some(s.(phase := Validate))
    else None
  }

  // ------------------------------------------------------------------ proofs

  // evaluateGate's "passing && !stale" is exactly F2 freshness.
  lemma CheckSatisfiedIsFresh(s: State, c: Check)
    ensures CheckSatisfied(s, c) <==> Fresh(s, c)
  {}

  // --- verdict soundness (refines the TLA+ model's nondeterministic verdicts)

  lemma TlcPassedOnlyOnCompletedCheck(r: TlcRun)
    ensures InterpretTlc(r) == Passed <==>
      (r.kind == Exited && r.exitCode == 0 && r.completed && r.tally.Some? &&
       r.tally.value.queued == 0 && r.tally.value.distinct > 0 && r.properties > 0 && r.idle == Some(0))
  {}

  lemma TlcViolationIsFailedNotError(r: TlcRun)
    requires r.kind == Exited && 10 <= r.exitCode <= 14
    ensures InterpretTlc(r) == Failed
  {}

  // Also: a run that proved nothing is not a pass.
  lemma DafnyVerifiedOnlyWithZeroErrors(r: DafnyRun)
    ensures InterpretDafnyVerify(r) == Verified <==>
      (r.kind == Exited && r.exitCode == 0 && r.counts.Some? &&
       r.counts.value.errors == 0 && r.counts.value.verified > 0)
  {}

  lemma DafnyBuiltOnlyWithOutput(r: BuildRun)
    ensures InterpretDafnyBuild(r) == Built <==> (r.kind == Exited && r.exitCode == 0 && r.fileCount > 0)
  {}

  // A missing tool never yields a passing verdict.
  lemma MissingToolNeverPasses(t: TlcRun, d: DafnyRun, b: BuildRun)
    requires t.kind == Missing && d.kind == Missing && b.kind == Missing
    ensures InterpretTlc(t) == Skipped && InterpretDafnyVerify(d) == Skipped && InterpretDafnyBuild(b) == Skipped
  {}

  // --- F3: what each gate demands (pins down Gate(); mutation M6 —
  // dropping Dafny from the implement gate — otherwise went unnoticed).
  lemma GateRequirements(s: State, p: Phase)
    requires GateOpen(s, p)
    ensures p in {DafnyRefine, DafnyProve, DafnyBuild, Implement, Validate} ==> Fresh(s, Tla)
    ensures p in {DafnyBuild, Implement, Validate} ==> Fresh(s, Dafny)
  {}

  // --- INV5 OpenQuestionCloses

  lemma OpenQuestionCloses(s: State, p: Phase, force: bool)
    requires s.openQuestions > 0
    requires p in {DafnyRefine, DafnyProve, DafnyBuild, Implement, Validate}
    ensures !GateOpen(s, p)
    ensures Enter(s, p, force).None? && ValidateSpec(s, true).None? && ValidateSpec(s, false).None? && StartBuild(s, force).None?
  {}

  lemma OpenQuestionNeverAdvances(s: State, c: Check, verdict: Status, snapshot: Hash)
    requires s.openQuestions > 0
    ensures Finish(s, c, verdict, snapshot).phase == s.phase
  {}

  // --- INV6 AnswerNeedsNewCheck

  // What TLC says about the model from before an answer opens no gate, whether
  // it was recorded then or arrives later.
  lemma AnswerNeedsNewCheck(s: State, verdict: Status, p: Phase)
    requires s.openQuestions > 0 && Gate(p) != {}
    ensures var s' := Settle(s, true).value;
      (Rec(s, Tla).inputsHash == Some(CurrentInput(s, Tla)) ==> !Fresh(s', Tla) && !GateOpen(s', p)) &&
      !GateOpen(Finish(s', Tla, verdict, CurrentInput(s, Tla)), p) &&
      Finish(s', Tla, verdict, CurrentInput(s, Tla)).phase == s.phase
  {}

  // An older result does not come back with a later answer either.
  lemma AnswersOnlyGrow(s: State, answered: bool)
    ensures Ask(s).answers == s.answers
    ensures Settle(s, answered).Some? ==> Settle(s, answered).value.answers >= s.answers
  {}

  // Apart from that, asking and settling change neither a verdict nor the
  // phase. A proof stays: it is about the model, which has to be checked again.
  lemma QuestionsKeepTheRest(s: State, c: Check, answered: bool)
    ensures Fresh(Ask(s), c) <==> Fresh(s, c)
    ensures Ask(s).phase == s.phase && Ask(s).overrides == s.overrides
    ensures Settle(s, answered).Some? ==>
      (c != Tla || !answered ==> (Fresh(Settle(s, answered).value, c) <==> Fresh(s, c))) &&
      Settle(s, answered).value.phase == s.phase && Settle(s, answered).value.overrides == s.overrides
    ensures Settle(Ask(s), false) == Some(s)
  {}

  // A Dafny result does not outlive the model its contract came from.
  lemma DafnyDependsOnBothInputs(s: State, tlaInput: Content, dfyInput: Content)
    requires Fresh(s, Dafny) && (tlaInput != s.tlaInput || dfyInput != s.dfyInput)
    ensures !Fresh(Edit(s, tlaInput, dfyInput), Dafny)
  {}

  // Ungated phases are always enterable (moving backwards is never blocked).
  lemma UngatedAlwaysOpen(s: State, p: Phase)
    requires p in {Discovery, Requirements, TlaModel, TlaCheck}
    ensures GateOpen(s, p)
  {}

  // --- INV2 NonPassingNeverOpens

  lemma NonPassingNeverOpens(s: State, p: Phase, c: Check)
    requires GateOpen(s, p) && c in Gate(p)
    ensures Rec(s, c).status == Passing(c)
    ensures Rec(s, c).status !in {Pending, Failed, Error, Timeout, Skipped}
  {}

  // --- INV1 NoCreditForUnseenContent
  // A check is fresh after a run only if the run examined the current input.

  lemma FinishCreditsOnlyExaminedContent(s: State, c: Check, verdict: Status, snapshot: Hash)
    ensures Fresh(Finish(s, c, verdict, snapshot), c) ==> snapshot == CurrentInput(s, c)
  {
    var s1 := SetRec(s, c, CheckRecord(verdict, Some(snapshot)));
    assert CurrentInput(s1, c) == CurrentInput(s, c);
  }

  // Editing an input invalidates every check that consumed it.
  lemma EditInvalidates(s: State, tlaInput: Content, dfyInput: Content, c: Check)
    requires CurrentInput(Edit(s, tlaInput, dfyInput), c) != CurrentInput(s, c)
    requires Fresh(s, c)
    ensures !Fresh(Edit(s, tlaInput, dfyInput), c)
  {}

  // --- INV3 EntrySound, as a property of every transition that sets the phase.
  // (The TLA+ ghost `entry` becomes these two-state lemmas.)

  // Explicit transitions: open gate, or --force with the override recorded.
  lemma EnterSound(s: State, p: Phase, force: bool)
    ensures var r := Enter(s, p, force);
      r.Some? ==>
        (GateOpen(r.value, p) && r.value.overrides == s.overrides) ||
        (force && r.value.overrides == s.overrides + [p])
    ensures !force && Enter(s, p, force).Some? ==> GateOpen(s, p)
    ensures Enter(s, p, force).Some? ==> Enter(s, p, force).value.phase == p
    ensures Enter(s, Validate, force).None?
  {}

  lemma StartBuildSound(s: State, force: bool)
    ensures var r := StartBuild(s, force);
      r.Some? ==>
        r.value.phase == s.phase &&
        ((GateOpen(s, DafnyBuild) && r.value.overrides == s.overrides) ||
         (force && r.value.overrides == s.overrides + [DafnyBuild]))
  {}

  // Automatic transitions: the phase moves only through a gate that is open
  // in the *post*-state (after the verdict is recorded). This is the
  // property the three TLC counter-examples violated.
  lemma FinishSound(s: State, c: Check, verdict: Status, snapshot: Hash)
    ensures var s' := Finish(s, c, verdict, snapshot);
      s'.phase != s.phase ==> GateOpen(s', s'.phase) && s'.phase == AutoTarget(c) && Fresh(s', c)
    ensures Finish(s, c, verdict, snapshot).overrides == s.overrides
    ensures verdict != Passing(c) ==> Finish(s, c, verdict, snapshot).phase == s.phase
  {}

  // D2: finishing a check never moves the phase backwards.
  lemma FinishNeverRegresses(s: State, c: Check, verdict: Status, snapshot: Hash)
    ensures Rank(Finish(s, c, verdict, snapshot).phase) >= Rank(s.phase)
  {}

  // Counter-example 2 (edited mid-run) can no longer advance — for any
  // check, including build (finding D1).
  lemma StaleSnapshotNeverAdvances(s: State, c: Check, verdict: Status, snapshot: Hash)
    requires snapshot != CurrentInput(s, c)
    ensures Finish(s, c, verdict, snapshot).phase == s.phase
  {
    var s1 := SetRec(s, c, CheckRecord(verdict, Some(snapshot)));
    assert CurrentInput(s1, c) == CurrentInput(s, c);
    assert !Fresh(s1, c);
  }

  lemma ValidateSound(s: State, usesBuild: bool)
    ensures ValidateSpec(s, usesBuild).Some? ==>
      GateOpen(ValidateSpec(s, usesBuild).value, Validate) &&
      (usesBuild ==> Fresh(ValidateSpec(s, usesBuild).value, Build)) &&
      ValidateSpec(s, usesBuild).value.overrides == s.overrides
  {}

  // Whatever became of a build nobody uses, it does not keep a spec open.
  lemma UnusedBuildNeverBlocks(s: State)
    requires GateOpen(s, Validate)
    ensures ValidateSpec(s, false).Some?
  {}

  // Edits never move the phase.
  lemma EditKeepsPhase(s: State, a: Content, b: Content)
    ensures Edit(s, a, b).phase == s.phase && Edit(s, a, b).overrides == s.overrides
  {}
}
