# From the TLA+ model to the Dafny contract

What an implementation has to satisfy is not written by hand. `rd-flow dafny
scaffold` and every `rd-flow dafny verify` derive it from `tla/model.tla` and
`tla/model.cfg`:

| File in `dafny/` | Written by | Contents |
| ---------------- | ---------- | -------- |
| `model.dfy`      | rd-flow, always overwritten | the TLA+ definitions as Dafny predicates and functions: `State`, `Constants`, every action, the invariant |
| `contract.dfy`   | rd-flow, always overwritten | one method per action, with the contract, that does nothing but call `spec.dfy` |
| `spec.dfy` and any other `.dfy` | you | the bodies, and the lemmas they need |

`dafny verify` runs on `contract.dfy`. So the obligation is stated outside the
code that has to meet it: an `ensures` in `spec.dfy` that is too weak, or that
says something else than the model, makes the call in `contract.dfy`
unprovable.

## What is proved

For each action `A` with parameters `p`, for **every** state, every value of
the constants (not only those in `model.cfg`) and every value of `p`, *given*
the ASSUMEs and the invariants of `model.cfg`, the method returns one of:

- `TLA.Done(state)`: `p` is within its bounds, and `A(p)` is a step from `pre`
  to `state`.
- `TLA.Refused`: `p` is outside its bounds, or no step `A(p)` exists from `pre`.

So the check whether an action can happen now is part of what is proved. With

```tla
Withdraw(a) == a <= balance /\ balance' = balance - a
Next == \E a \in 1..Max : Withdraw(a) \/ …
```

an implementation that pays out more than the balance does not verify, and
neither does one that refuses an amount the model allows:

```dafny
method Withdraw(consts: Constants, pre: State, a: int) returns (outcome: TLA.Outcome<State>)
  …
{
  if a < 1 || a > consts.Max || a > pre.balance { return TLA.Refused; }
  return TLA.Done(State(pre.balance - a));
}
```

The contract asks nothing of the caller about the action or its arguments.
What it still assumes is that `pre` satisfies the invariant.

`Start` returns a state that satisfies the initial predicate.

What TLA+ binds around an action (`\E u \in Users : Send(u)`) is a parameter:
the caller picks it, and the implementation must handle all values. What an
action binds inside itself is a choice left to the implementation. If the
environment makes a choice, such as the outcome of a request, bind it around
the action.

Not proved here:

- *That the invariant holds.* The contract relies on it. TLC checks it, within
  the bounds of `model.cfg`.
- *Fairness, and any other PROPERTY.* They stay with TLC; `model.dfy` lists the
  fairness that was left out. Another temporal formula in the specification,
  such as `[]P`, is an error: TLC does not enforce it.
- *States TLC did not look at.* With a `CONSTRAINT`, `SYMMETRY` or the like in
  `model.cfg`, the summary of `tla check` says so.
- *That code outside Dafny does the same* (see `validate`).

## Why the translation can be trusted, and how far

It is deterministic: the same model gives the same bytes. That alone does not
make it right, so:

1. **TLA+'s own parser reads the model.** rd-flow works on the syntax tree of
   SANY, the parser TLC uses, and cannot disagree with it about precedence,
   indentation or which definition a name refers to.
2. **One rule per operator, and no default.** An action stays a relation
   between the state before and after; nothing is simplified or guessed.
   Whatever has no rule stops the translation with its position in the file.
   Where TLA+ leaves a value unspecified (`f[x]` outside the domain), nothing
   can be proved about the Dafny value except that it has the type inferred for
   it. Where several arms of a `CASE` apply with different values, the contract
   does not say which one counts, as TLA+ does not.
3. **Every `dafny verify` compares the result with TLC.** An executable copy
   of `model.dfy` has to accept each step TLC takes from the original model,
   and to reject the others: what each action would do without its guards,
   steps with one variable changed, and unrelated states. The same goes for
   initial states. For each argument an action can be given, TLC's own
   `ENABLED` has to agree on whether the action can happen, which is what
   decides between `Done` and `Refused`. The invariants have to hold in every state compared, and
   ASSUME for the constants in `model.cfg`; whether they reject enough is not
   checked, because one that is too weak only makes the contract harder to
   meet. Up to 1,000 reachable states all are compared, above that a fixed
   sample of 250, spread over all of them or, above 50,000, over long random
   walks; the verdict says how many.

The third point is a test, not a proof of the translator. A mistake that shows
only with other constants, or only in states outside the sample, would get
through. TLC also takes the first arm of a `CASE` that applies and stops
evaluating a formula once it knows the result, where TLA+ promises neither: a
model that depends on it can be reported as different from TLC.

## Supported TLA+

- `CONSTANT`s given as numbers, strings, booleans, model values and sets of
  these; `ASSUME`; `EXTENDS` of standard modules and of modules in `tla/`
- `Init /\ [][Next]_vars` with `WF` and `SF`, in one definition or built up from
  several, or `INIT` and `NEXT`
- booleans, integers, strings, sets, functions with a finite domain, records,
  tuples used as sequences, `Seq` operators, `EXCEPT` with `@`, `CASE`,
  `IF`, `LET` (also with parameters), `\A` / `\E` over finite sets,
  `UNCHANGED`, `Cardinality`, `:>` and `@@`
- `Nat`, `Int`, `STRING`, `Seq(S)`, `SUBSET S`, `[S -> T]` and `[f : S]` on
  the right of `\in` and `\subseteq`

Not supported, among others: `CHOOSE`, recursive definitions, `INSTANCE`,
higher-order operators, priming a parameter that stands for a state expression
(`Keep(v) == v' = v`, used as `Keep(x)`), sequences whose elements differ in type, sets that mix
types (`{0, "a"}`), sets of functions or subsets used as a value, and
`Proc <- MCProc` in `model.cfg`.

`tla check` already says when a model is outside this subset.

TLA+ is untyped and Dafny is not, so types are inferred from use. If a type
cannot be told, an invariant such as `TypeOK` settles it.

## What `spec.dfy` may contain

Dafny proves what it is asked, given what a file tells it to believe. Files you
write may therefore not contain `assume` or `expect`, attributes other than
those that only steer the proof search (so no `{:axiom}`, `{:extern}`,
`{:verify false}`), or an `include` from outside `dafny/`. For attributes this
is a list of what is allowed: one rd-flow does not know is refused.

Every method, function, predicate, lemma and constructor needs a body. Dafny
believes the signature of one without, and warns only if it has an `ensures`:
a method that returns a value of an empty type proves anything after its call,
without a warning. This also refuses a trait member that has no body. rd-flow
finds the body without parsing Dafny completely. Where it cannot tell, it
refuses; in practice that is a last clause ending in a type with parameters
(`x is set<int>`), or one with a `match` without braces. Put parentheses
around that expression.

Other things left out are left to Dafny: it warns about a loop or `forall`
statement without a body, and a warning fails the run; it rejects a constant
or field without a value if its type may be empty. `abstract` and `replaceable`
modules and iterators are refused, because they hold declarations Dafny
believes as they stand. So are control characters such as a
carriage return in the middle of a line, which Dafny may read differently from
how the line looks.
