# Dafny refinement

Goal: an implementation of the contract that rd-flow derives from the TLA+
model.

`rd-flow dafny scaffold <name>` writes `model.dfy` (the model in Dafny),
`contract.dfy` (what each operation must satisfy) and, once, `spec.dfy` (the
operations without bodies).

Rules:

1. Write only `spec.dfy` and files it includes from `dafny/`. `model.dfy` and
   `contract.dfy` are rewritten on every verify; a change there is lost.
2. The contract is wrong? Then the model is: change `tla/model.tla`, re-run
   `rd-flow tla check`, and verify again. Never bend a clause in `spec.dfy`
   instead; `contract.dfy` does not look at it.
3. A bound variable around an action in `Next` is a parameter that callers
   choose; one inside the action is the implementation's choice. If the
   outcome of something is not up to the implementation, bind it outside.
4. Every operation decides for itself whether it can happen. Return
   `TLA.Done(state)` for a step the model allows, and `TLA.Refused` only when
   it allows none with these arguments. Do not move that check to the caller
   with a `requires`: `contract.dfy` calls without one.
5. If the scaffold stops because something is outside the supported subset,
   rewrite that part of the model with the listed constructs. Do not drop it.
6. Concrete data types of your own are welcome. Relate them to `Model.State`
   with a function, and record why in `refinement.md`.

Exit condition: every operation in `spec.dfy` has a body, and `refinement.md`
explains any representation of your own.
