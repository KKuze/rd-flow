include "model.dfy"

module Demo {
  import opened Model
  import TLA

  method Start(consts: Constants) returns (post: State)
    requires Assumptions(consts)
    requires exists next: State :: Initial(consts, next)
    ensures Initial(consts, post)
  {
    var c :| c in consts.Callers;
    post := State(0, c);
  }

  method Step(consts: Constants, pre: State, c: TLA.ModelValue) returns (outcome: TLA.Outcome<State>)
    ensures outcome.Done? ==> c in consts.Callers && Model.Step(consts, pre, outcome.state, c)
    ensures outcome.Refused? ==> !(c in consts.Callers && pre.n < consts.Max)
  {
    if c !in consts.Callers || pre.n >= consts.Max {
      return TLA.Refused;
    }
    return TLA.Done(State(pre.n + 1, c));
  }

  method Reset(consts: Constants, pre: State) returns (outcome: TLA.Outcome<State>)
    ensures outcome.Done? ==> Model.Reset(consts, pre, outcome.state)
    ensures outcome.Refused? ==> pre.n <= 0
  {
    if pre.n <= 0 {
      return TLA.Refused;
    }
    assert 0 in TLA.Range(0, pre.n - 1);
    return TLA.Done(pre.(n := 0));
  }
}
