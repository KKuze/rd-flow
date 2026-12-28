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

  method Step(consts: Constants, pre: State, c: TLA.ModelValue) returns (post: State)
    requires pre.n < consts.Max
    ensures Model.Step(consts, pre, post, c)
  {
    post := State(pre.n + 1, c);
  }

  method Reset(consts: Constants, pre: State) returns (post: State)
    requires pre.n > 0
    ensures Model.Reset(consts, pre, post)
  {
    assert 0 in TLA.Range(0, pre.n - 1);
    post := pre.(n := 0);
  }
}
