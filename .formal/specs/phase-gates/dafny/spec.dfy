// Implementation of the contract in contract.dfy (derived from
// tla/model.tla): every step is taken by the functions in gates.dfy, which
// are the ones rd-flow's JavaScript is compared with.
//
// The model names files, checks and phases with strings; gates.dfy has
// datatypes for them. `Abs` translates a model state, and the lemmas say that
// both sides mean the same by "fresh" and "gate open".

include "model.dfy"
include "gates.dfy"

module PhaseGates {
  import opened Model
  import TLA
  import G = Gates

  // ------------------------------------------------------------------ names

  function CheckOf(c: string): G.Check {
    if c == "tla" then G.Tla else if c == "dafny" then G.Dafny else G.Build
  }

  function StatusOf(s: string): G.Status {
    if s == "pending" then G.Pending
    else if s == "passed" then G.Passed
    else if s == "verified" then G.Verified
    else if s == "built" then G.Built
    else if s == "skipped" then G.Skipped
    else G.Failed
  }

  // The model has one phase for every ungated one.
  function PhaseOf(p: string): G.Phase {
    if p == "dafny-refine" then G.DafnyRefine
    else if p == "dafny-prove" then G.DafnyProve
    else if p == "dafny-build" then G.DafnyBuild
    else if p == "implement" then G.Implement
    else if p == "validate" then G.Validate
    else G.TlaModel
  }

  function PhaseName(p: G.Phase): string {
    match p
    case DafnyRefine => "dafny-refine"
    case DafnyProve  => "dafny-prove"
    case DafnyBuild  => "dafny-build"
    case Implement   => "implement"
    case Validate    => "validate"
    case _           => "tla-model"
  }

  // ------------------------------------------------------------------ states

  predicate Shaped(s: State) {
    s.content.Keys == {"tla", "dfy"} && s.status.Keys == {"tla", "dafny", "build"} &&
    s.hash.Keys == {"tla", "dafny", "build"} && s.running.Keys == {"tla", "dafny", "build"} &&
    s.examined.Keys == {"tla", "dafny", "build"} &&
    s.hash["tla"].Keys == {"tla", "dfy"} && s.hash["dafny"].Keys == {"tla", "dfy"} && s.hash["build"].Keys == {"tla", "dfy"} &&
    s.running["tla"].Keys == {"tla", "dfy"} && s.running["dafny"].Keys == {"tla", "dfy"} && s.running["build"].Keys == {"tla", "dfy"}
  }

  function Part(consts: Constants, v: TLA.ModelValue): G.Option<G.Content> {
    if v == consts.None then G.None else G.Some(v.name)
  }

  // The model does not count answers: it marks what TLC read before the last
  // one. Here that is a run at 0 answers where there is now 1.
  function HashOf(consts: Constants, h: map<string, TLA.ModelValue>, c: string): G.Hash
    requires h.Keys == {"tla", "dfy"}
  {
    G.Hash(Part(consts, h["tla"]), Part(consts, h["dfy"]),
           if c != "tla" then G.None else if h["tla"] == consts.Outdated then G.Some(0) else G.Some(1))
  }

  function Record(consts: Constants, s: State, c: string): G.CheckRecord
    requires Shaped(s) && c in s.hash
  {
    G.CheckRecord(StatusOf(s.status[c]), G.Some(HashOf(consts, s.hash[c], c)))
  }

  function Abs(consts: Constants, s: State): G.State
    requires Shaped(s)
  {
    G.State(s.content["tla"].name, s.content["dfy"].name,
            Record(consts, s, "tla"), Record(consts, s, "dafny"), Record(consts, s, "build"),
            PhaseOf(s.phase), [], if s.asking then 1 else 0, 1)
  }

  function Snap(consts: Constants, s: State, c: string): map<string, TLA.ModelValue>
    requires Shaped(s)
  {
    map["tla" := if c == "build" then consts.None else s.content["tla"],
        "dfy" := if c == "tla" then consts.None else s.content["dfy"]]
  }

  // ------------------------------------------------------------------ both sides agree

  // What the proofs need of the model's invariant, without its quantifiers.
  ghost predicate Usable(consts: Constants, s: State) {
    Shaped(s) &&
    s.content["tla"] !in {consts.None, consts.Outdated} && s.content["dfy"] != consts.None &&
    s.status["tla"] in Known() && s.status["dafny"] in Known() && s.status["build"] in Known() &&
    s.phase in Phases(consts)
  }
  ghost function Known(): set<string> { {"pending", "failed", "skipped", "passed", "verified", "built"} }

  lemma InvariantIsUsable(consts: Constants, s: State)
    requires Assumptions(consts) && Invariant(consts, s)
    ensures Usable(consts, s)
  {
    assert TypeOK(consts, s);
    TypedIsUsable(consts, s);
  }

  lemma TypedIsUsable(consts: Constants, s: State)
    requires Assumptions(consts) && TypeOK(consts, s)
    ensures Usable(consts, s)
  {
    assert "tla" in s.content && "dfy" in s.content;
    assert s.content["tla"] in consts.Contents && s.content["dfy"] in consts.Contents;
    forall c | c in {"tla", "dafny", "build"}
      ensures c in s.status && c in s.hash && c in s.running && c in s.examined
      ensures s.status[c] in Known()
      ensures s.hash[c].Keys == {"tla", "dfy"} && s.running[c].Keys == {"tla", "dfy"}
    {
      assert c in Checks(consts);
      assert s.status[c] in Statuses(consts);
      StatusesAreKnown(consts, s.status[c]);
    }
  }

  lemma StatusesAreKnown(consts: Constants, s: string)
    requires s in Statuses(consts)
    ensures s in Known()
  {
    PassingIs(consts);
  }

  // Dafny compares strings element by element; these spell out the cases.
  lemma NamesDiffer()
    ensures "tla" != "dfy" && "tla" != "dafny" && "tla" != "build" && "dafny" != "build"
  {
    assert "tla"[0] != "dfy"[0];
    assert "dafny"[0] != "build"[0];
  }

  lemma ReadsIs(consts: Constants)
    ensures Reads(consts).Keys == {"tla", "dafny", "build"}
    ensures Reads(consts)["tla"] == {"tla"}
    ensures Reads(consts)["dafny"] == {"tla", "dfy"}
    ensures Reads(consts)["build"] == {"dfy"}
  {
    NamesDiffer();
  }

  lemma PassingIs(consts: Constants)
    ensures Passing(consts).Keys == {"tla", "dafny", "build"}
    ensures Passing(consts)["tla"] == "passed"
    ensures Passing(consts)["dafny"] == "verified"
    ensures Passing(consts)["build"] == "built"
  {
    NamesDiffer();
  }

  lemma SnapIsSnapshot(consts: Constants, s: State, c: string)
    requires Shaped(s) && c in {"tla", "dafny", "build"}
    ensures Snap(consts, s, c) == Snapshot(consts, s.content, c)
  {
    NamesDiffer();
    ReadsIs(consts);
  }

  lemma StatusMeansPassing(s: string, c: string)
    requires s in Known() && c in {"tla", "dafny", "build"}
    ensures StatusOf(s) == G.Passing(CheckOf(c)) <==>
      s == (if c == "tla" then "passed" else if c == "dafny" then "verified" else "built")
  {
    NamesDiffer();
    assert |"passed"| == 6 && |"failed"| == 6 && "passed"[0] != "failed"[0];
    assert |"pending"| == |"skipped"| == 7;
    assert |"verified"| == 8 && |"built"| == 5;
  }

  lemma SameHash(consts: Constants, a: map<string, TLA.ModelValue>, b: map<string, TLA.ModelValue>, c: string)
    requires a.Keys == {"tla", "dfy"} && b.Keys == {"tla", "dfy"}
    ensures HashOf(consts, a, c) == HashOf(consts, b, c) <==> a == b
  {
    if HashOf(consts, a, c) == HashOf(consts, b, c) {
      assert a["tla"] == b["tla"];
      assert a["dfy"] == b["dfy"];
    }
  }

  lemma FreshAgrees(consts: Constants, s: State, c: string)
    requires Usable(consts, s) && c in {"tla", "dafny", "build"}
    ensures Fresh(consts, s, c) <==> G.Fresh(Abs(consts, s), CheckOf(c))
  {
    NamesDiffer();
    PassingIs(consts);
    SnapIsSnapshot(consts, s, c);
    StatusMeansPassing(s.status[c], c);
    var now := Snap(consts, s, c);
    SameHash(consts, s.hash[c], now, c);
    assert G.Rec(Abs(consts, s), CheckOf(c)) == Record(consts, s, c);
    assert G.CurrentInput(Abs(consts, s), CheckOf(c)) == HashOf(consts, now, c);
  }

  lemma PhasesAre(consts: Constants, p: string)
    requires p in Phases(consts)
    ensures PhaseName(PhaseOf(p)) == p
    ensures G.Rank(PhaseOf(p)) == TLA.At(Rank(consts), p) + (if p == "tla-model" then 2 else 3)
    ensures p in {"dafny-refine", "dafny-prove"} <==> PhaseOf(p) in {G.DafnyRefine, G.DafnyProve}
    ensures p in {"dafny-build", "implement", "validate"} <==> PhaseOf(p) in {G.DafnyBuild, G.Implement, G.Validate}
  {
    assert |"tla-model"| == |"implement"| == 9 && "tla-model"[0] != "implement"[0];
    assert |"dafny-refine"| == 12 && |"dafny-prove"| == |"dafny-build"| == 11 && |"validate"| == 8;
    assert "dafny-prove"[6] != "dafny-build"[6];
  }

  lemma GateAgrees(consts: Constants, s: State, p: string)
    requires Usable(consts, s) && p in Phases(consts)
    ensures GateOpen(consts, s, p) <==> G.GateOpen(Abs(consts, s), PhaseOf(p))
  {
    var a := Abs(consts, s);
    PhasesAre(consts, p);
    FreshAgrees(consts, s, "tla");
    FreshAgrees(consts, s, "dafny");
    G.CheckSatisfiedIsFresh(a, G.Tla);
    G.CheckSatisfiedIsFresh(a, G.Dafny);
    NamesDiffer();
    assert GateOpen(consts, s, p) <==>
      (forall c :: c in Gate(consts, p) ==> Fresh(consts, s, c)) && (p in GatedPhases(consts) ==> !s.asking);
    if p in {"dafny-refine", "dafny-prove"} {
      assert Gate(consts, p) == {"tla"};
    } else if p in {"dafny-build", "implement", "validate"} {
      assert Gate(consts, p) == {"tla", "dafny"};
    } else {
      assert Gate(consts, p) == {};
    }
    assert p in GatedPhases(consts) <==> G.Gate(PhaseOf(p)) != {};
  }

  // ------------------------------------------------------------------ operations

  method Start(consts: Constants) returns (post: State)
    requires Assumptions(consts)
    requires exists next: State :: Initial(consts, next)
    ensures Initial(consts, post)
  {
    ghost var next: State :| Initial(consts, next);
    assert next.content["tla"] in consts.Contents;
    var v :| v in consts.Contents;
    var none := map["tla" := consts.None, "dfy" := consts.None];
    var nothing := map["tla" := none, "dafny" := none, "build" := none];
    assert none == NoSnapshot(consts);
    post := State(map["tla" := v, "dfy" := v],
                  map["tla" := "pending", "dafny" := "pending", "build" := "pending"],
                  nothing, nothing, nothing, "tla-model", "open", false);
  }

  method Edit(consts: Constants, pre: State, f: string, v: TLA.ModelValue) returns (outcome: TLA.Outcome<State>)
    requires Assumptions(consts) && Invariant(consts, pre)
    ensures outcome.Done? ==> f in Files(consts) && v in consts.Contents && Model.Edit(consts, pre, outcome.state, f, v)
    ensures outcome.Refused? ==> !(f in Files(consts) && v in consts.Contents && v != TLA.At(pre.content, f))
  {
    InvariantIsUsable(consts, pre);
    outcome := EditStep(consts, pre, f, v);
  }

  method EditStep(consts: Constants, pre: State, f: string, v: TLA.ModelValue) returns (outcome: TLA.Outcome<State>)
    requires Usable(consts, pre)
    ensures outcome.Done? ==> f in Files(consts) && v in consts.Contents && Model.Edit(consts, pre, outcome.state, f, v)
    ensures outcome.Refused? ==> !(f in Files(consts) && v in consts.Contents && v != TLA.At(pre.content, f))
  {
    if f !in {"tla", "dfy"} || v !in consts.Contents || v == pre.content[f] {
      return TLA.Refused;
    }
    return TLA.Done(pre.(content := pre.content[f := v]));
  }

  method Ask(consts: Constants, pre: State) returns (outcome: TLA.Outcome<State>)
    requires Assumptions(consts) && Invariant(consts, pre)
    ensures outcome.Done? ==> Model.Ask(consts, pre, outcome.state)
    ensures outcome.Refused? ==> !(true)
  {
    InvariantIsUsable(consts, pre);
    var after := G.Ask(Abs(consts, pre));
    return TLA.Done(pre.(asking := after.openQuestions > 0));
  }

  // The model only knows whether a question is open, so how many are is not
  // in `pre`; `left` says whether others remain.
  method Settle(consts: Constants, pre: State, left: bool, answered: bool) returns (outcome: TLA.Outcome<State>)
    requires Assumptions(consts) && Invariant(consts, pre)
    ensures outcome.Done? ==> Model.Settle(consts, pre, outcome.state, left, answered)
    ensures outcome.Refused? ==> !(pre.asking)
  {
    InvariantIsUsable(consts, pre);
    var before := Abs(consts, pre).(openQuestions := if !pre.asking then 0 else if left then 2 else 1);
    var after := G.Settle(before, answered);
    if after.None? {
      return TLA.Refused;
    }
    // One more answer than a TLA+ run has seen: what it read is outdated.
    if after.value.answers == before.answers {
      return TLA.Done(pre.(asking := after.value.openQuestions > 0));
    }
    return TLA.Done(pre.(
      asking := after.value.openQuestions > 0,
      hash := Lapsed(consts, pre.hash),
      examined := Lapsed(consts, pre.examined),
      running := Lapsed(consts, pre.running)));
  }

  function Lapsed(consts: Constants, m: map<string, map<string, TLA.ModelValue>>): map<string, map<string, TLA.ModelValue>>
    requires "tla" in m
    ensures Lapsed(consts, m) == Model.Lapse(consts, m)
  {
    var none := map["tla" := consts.None, "dfy" := consts.None];
    var before := map["tla" := consts.Outdated, "dfy" := consts.None];
    assert none == NoSnapshot(consts);
    assert before == BeforeAnswer(consts) by { NamesDiffer(); }
    if m["tla"] == none then m else m["tla" := before]
  }

  method StartCheck(consts: Constants, pre: State, c: string) returns (outcome: TLA.Outcome<State>)
    requires Assumptions(consts) && Invariant(consts, pre)
    ensures outcome.Done? ==> c in {"tla", "dafny"} && Model.StartCheck(consts, pre, outcome.state, c)
    ensures outcome.Refused? ==> !(c in {"tla", "dafny"} && TLA.At(pre.running, c) == NoSnapshot(consts))
  {
    InvariantIsUsable(consts, pre);
    outcome := StartCheckStep(consts, pre, c);
  }

  method StartCheckStep(consts: Constants, pre: State, c: string) returns (outcome: TLA.Outcome<State>)
    requires Usable(consts, pre)
    ensures outcome.Done? ==> c in {"tla", "dafny"} && Model.StartCheck(consts, pre, outcome.state, c)
    ensures outcome.Refused? ==> !(c in {"tla", "dafny"} && TLA.At(pre.running, c) == NoSnapshot(consts))
  {
    if c !in {"tla", "dafny"} || !Idle(consts, pre, c) {
      return TLA.Refused;
    }
    SnapIsSnapshot(consts, pre, c);
    return TLA.Done(pre.(running := pre.running[c := Snap(consts, pre, c)]));
  }

  // No run of c is in flight.
  predicate Idle(consts: Constants, s: State, c: string)
    requires Shaped(s) && c in {"tla", "dafny", "build"}
    ensures Idle(consts, s, c) <==> TLA.At(s.running, c) == NoSnapshot(consts)
  {
    var none := map["tla" := consts.None, "dfy" := consts.None];
    assert none == NoSnapshot(consts);
    s.running[c] == none
  }

  method StartBuild(consts: Constants, pre: State) returns (outcome: TLA.Outcome<State>)
    requires Assumptions(consts) && Invariant(consts, pre)
    ensures outcome.Done? ==> Model.StartBuild(consts, pre, outcome.state)
    ensures outcome.Refused? ==> !(!pre.asking && TLA.At(pre.running, "build") == NoSnapshot(consts))
  {
    InvariantIsUsable(consts, pre);
    outcome := StartBuildStep(consts, pre);
  }

  method StartBuildStep(consts: Constants, pre: State) returns (outcome: TLA.Outcome<State>)
    requires Usable(consts, pre)
    ensures outcome.Done? ==> Model.StartBuild(consts, pre, outcome.state)
    ensures outcome.Refused? ==> !(!pre.asking && TLA.At(pre.running, "build") == NoSnapshot(consts))
  {
    // The model's step is the one with --force, so only a question refuses it.
    if !Idle(consts, pre, "build") || G.StartBuild(Abs(consts, pre), true).None? {
      return TLA.Refused;
    }
    SnapIsSnapshot(consts, pre, "build");
    return TLA.Done(pre.(running := pre.running["build" := Snap(consts, pre, "build")]));
  }

  // The verdict is recorded with the hash taken at the start.
  function Recorded(pre: State, c: string, v: string): State
    requires c in pre.running
  {
    pre.(status := pre.status[c := v], hash := pre.hash[c := pre.running[c]])
  }

  lemma RecordedAgrees(consts: Constants, pre: State, c: string, v: string)
    requires Usable(consts, pre) && c in {"tla", "dafny", "build"} && v in Verdicts(consts, c)
    ensures Usable(consts, Recorded(pre, c, v))
    ensures G.SetRec(Abs(consts, pre), CheckOf(c), G.CheckRecord(StatusOf(v), G.Some(HashOf(consts, pre.running[c], c))))
         == Abs(consts, Recorded(pre, c, v))
  {
    NamesDiffer();
    PassingIs(consts);
    assert v in Known();
  }

  // What the model calls open, own and fwd is what G.AutoAdvance asks.
  lemma MoveAgrees(consts: Constants, pre: State, c: string, v: string)
    requires Usable(consts, pre) && c in {"tla", "dafny", "build"} && v in Verdicts(consts, c)
    ensures AutoTarget(consts, c) in Phases(consts)
    ensures PhaseOf(AutoTarget(consts, c)) == G.AutoTarget(CheckOf(c))
    ensures FinishCheck_move(consts, pre, v, c) <==>
      G.Finish(Abs(consts, pre), CheckOf(c), StatusOf(v), HashOf(consts, pre.running[c], c)).phase != PhaseOf(pre.phase)
    ensures FinishCheck_move(consts, pre, v, c) ==> FinishCheck_open(consts, pre, c, v)
  {
    NamesDiffer();
    PassingIs(consts);
    RecordedAgrees(consts, pre, c, v);
    var recorded := Recorded(pre, c, v);
    var target := AutoTarget(consts, c);
    assert target == if c == "tla" then "dafny-refine" else if c == "dafny" then "dafny-build" else "implement";
    PhasesAre(consts, target);
    PhasesAre(consts, pre.phase);
    StatusMeansPassing(v, c);
    FreshAgrees(consts, recorded, c);
    GateAgrees(consts, recorded, target);
    assert FinishCheck_st(consts, pre, c, v) == recorded.status;
    assert FinishCheck_h(consts, pre, c) == recorded.hash;
    assert FinishCheck_open(consts, pre, c, v) <==> GateOpen(consts, recorded, target);
    assert FinishCheck_own(consts, pre, c, v) <==> Fresh(consts, recorded, c);
  }

  // The verdicts a check can end with.
  predicate Ends(c: string, v: string) {
    c in {"tla", "dafny", "build"} &&
    v in {"failed", "skipped", if c == "tla" then "passed" else if c == "dafny" then "verified" else "built"}
  }

  lemma EndsIsVerdict(consts: Constants, c: string, v: string)
    ensures Ends(c, v) <==> c in Checks(consts) && v in Verdicts(consts, c)
  {
    NamesDiffer();
    PassingIs(consts);
  }

  method FinishCheck(consts: Constants, pre: State, c: string, v: string) returns (outcome: TLA.Outcome<State>)
    requires Assumptions(consts) && Invariant(consts, pre)
    ensures outcome.Done? ==> c in Checks(consts) && v in Verdicts(consts, c) && Model.FinishCheck(consts, pre, outcome.state, c, v)
    ensures outcome.Refused? ==> !(c in Checks(consts) && v in Verdicts(consts, c) && TLA.At(pre.running, c) != NoSnapshot(consts))
  {
    InvariantIsUsable(consts, pre);
    EndsIsVerdict(consts, c, v);
    if !Ends(c, v) || Idle(consts, pre, c) {
      return TLA.Refused;
    }
    var post := FinishCheckStep(consts, pre, c, v);
    return TLA.Done(post);
  }

  method FinishCheckStep(consts: Constants, pre: State, c: string, v: string) returns (post: State)
    requires Usable(consts, pre)
    requires c in Checks(consts) && v in Verdicts(consts, c)
    requires TLA.At(pre.running, c) != NoSnapshot(consts)
    ensures Model.FinishCheck(consts, pre, post, c, v)
  {
    MoveAgrees(consts, pre, c, v);
    var snapshot := pre.running[c];
    var after := G.Finish(Abs(consts, pre), CheckOf(c), StatusOf(v), HashOf(consts, snapshot, c));
    var moved := after.phase != PhaseOf(pre.phase);
    PhasesAre(consts, AutoTarget(consts, c));
    var none := map["tla" := consts.None, "dfy" := consts.None];
    assert none == NoSnapshot(consts);
    post := Recorded(pre, c, v).(
      examined := pre.examined[c := snapshot],
      running := pre.running[c := none],
      phase := if moved then PhaseName(after.phase) else pre.phase,
      entry := if moved then "open" else pre.entry);
  }

  predicate CanEnter(p: string) {
    p in {"tla-model", "dafny-refine", "dafny-prove", "dafny-build", "implement"}
  }

  lemma EnterableIs(consts: Constants, p: string)
    ensures CanEnter(p) <==> p in Enterable(consts)
  {
    PhasesAre(consts, "validate");
    if CanEnter(p) {
      PhasesAre(consts, p);
    }
  }

  method Enter(consts: Constants, pre: State, p: string) returns (outcome: TLA.Outcome<State>)
    requires Assumptions(consts) && Invariant(consts, pre)
    ensures outcome.Done? ==> p in Enterable(consts) && Model.Enter(consts, pre, outcome.state, p)
    ensures outcome.Refused? ==> !(p in Enterable(consts) && (p in GatedPhases(consts) ==> !pre.asking))
  {
    InvariantIsUsable(consts, pre);
    EnterableIs(consts, p);
    if !CanEnter(p) {
      return TLA.Refused;
    }
    outcome := EnterStep(consts, pre, p);
  }

  method EnterStep(consts: Constants, pre: State, p: string) returns (outcome: TLA.Outcome<State>)
    requires Usable(consts, pre)
    requires p in Enterable(consts)
    ensures outcome.Done? ==> Model.Enter(consts, pre, outcome.state, p)
    ensures outcome.Refused? ==> !(p in GatedPhases(consts) ==> !pre.asking)
  {
    GateAgrees(consts, pre, p);
    PhasesAre(consts, p);
    PhasesAre(consts, "validate");
    // The model's step is the one with --force; without it a closed gate
    // means no step at all.
    var after := G.Enter(Abs(consts, pre), PhaseOf(p), true);
    if after.None? {
      return TLA.Refused;
    }
    return TLA.Done(pre.(phase := PhaseName(after.value.phase), entry := if after.value.overrides == [] then "open" else "forced"));
  }

  method Validate(consts: Constants, pre: State) returns (outcome: TLA.Outcome<State>)
    requires Assumptions(consts) && Invariant(consts, pre)
    ensures outcome.Done? ==> Model.Validate(consts, pre, outcome.state)
    ensures outcome.Refused? ==> !(GateOpen(consts, pre, "validate") && TLA.At(pre.status, "build") != "failed")
  {
    InvariantIsUsable(consts, pre);
    outcome := ValidateStep(consts, pre);
  }

  // Refused exactly when G.ValidateSpec refuses, which is what the JavaScript
  // is compared with.
  method ValidateStep(consts: Constants, pre: State) returns (outcome: TLA.Outcome<State>)
    requires Usable(consts, pre)
    ensures outcome.Done? ==> Model.Validate(consts, pre, outcome.state)
    ensures outcome.Refused? ==> !(GateOpen(consts, pre, "validate") && TLA.At(pre.status, "build") != "failed")
  {
    GateAgrees(consts, pre, "validate");
    PhasesAre(consts, "validate");
    FailedMeansFailed(pre.status["build"]);
    var after := G.ValidateSpec(Abs(consts, pre));
    if after.None? {
      return TLA.Refused;
    }
    return TLA.Done(pre.(phase := PhaseName(after.value.phase), entry := "open"));
  }

  lemma FailedMeansFailed(s: string)
    requires s in Known()
    ensures StatusOf(s) == G.Failed <==> s == "failed"
  {
    assert |"passed"| == |"failed"| == 6 && "passed"[0] != "failed"[0];
    assert |"pending"| == |"skipped"| == 7 && |"verified"| == 8 && |"built"| == 5;
  }
}
