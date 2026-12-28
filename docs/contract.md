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

For each action `A` with parameters `p`, for **every** state and every value
of the constants, not only those in `model.cfg`:

- *given* the ASSUMEs, the invariants of `model.cfg`, `p` within its bounds,
  and that `A(p)` can happen in the state `pre`,
- the method returns a state `post` such that `A(p)` is a step from `pre` to
  `post`.

`Start` returns a state that satisfies the initial predicate.

What TLA+ binds around an action (`\E u \in Users : Send(u)`) is a parameter:
the caller picks it, and the implementation must handle all values. What an
action binds inside itself is a choice left to the implementation. If the
environment makes a choice, such as the outcome of a request, bind it around
the action.

Not proved here:

- *That the invariant holds.* The contract relies on it. TLC checks it, within
  the bounds of `model.cfg`.
- *Liveness and fairness.* They stay with TLC; `model.dfy` lists what was left
  out.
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
   can be proved about the Dafny value.
3. **Every `dafny verify` compares the result with TLC.** An executable copy
   of `model.dfy` has to accept each step TLC takes from the original model,
   and to reject the others: what each action would do without its guards,
   steps with one variable changed, and unrelated states. The same goes for
   initial states, ASSUME and the invariants. Up to 1,000 reachable states
   all are compared, above that a fixed sample of 250; the verdict says how
   many.

The third point is a test, not a proof of the translator. A mistake that shows
only with other constants, or only in states outside the sample, would get
through.

## Supported TLA+

- `CONSTANT`s given as numbers, strings, booleans, model values and sets of
  these; `ASSUME`; `EXTENDS` of standard modules and of modules in `tla/`
- `Init /\ [][Next]_vars` with any fairness, or `INIT` and `NEXT`
- booleans, integers, strings, sets, functions with a finite domain, records,
  tuples used as sequences, `Seq` operators, `EXCEPT` with `@`, `CASE`,
  `IF`, `LET` (also with parameters), `\A` / `\E` over finite sets,
  `UNCHANGED`, `Cardinality`, `:>` and `@@`
- `Nat`, `Int`, `STRING`, `Seq(S)`, `SUBSET S`, `[S -> T]` and `[f : S]` on
  the right of `\in` and `\subseteq`

Not supported, among others: `CHOOSE`, recursive definitions, `INSTANCE`,
higher-order operators, sequences whose elements differ in type, sets that mix
types (`{0, "a"}`), sets of functions or subsets used as a value, and
`Proc <- MCProc` in `model.cfg`.

TLA+ is untyped and Dafny is not, so types are inferred from use. If a type
cannot be told, an invariant such as `TypeOK` settles it.

## What `spec.dfy` may contain

Dafny proves what it is asked, given what a file tells it to believe. Files you
write may therefore not contain `assume` or `expect`, attributes other than
those that only steer the proof search (so no `{:axiom}`, `{:extern}`,
`{:verify false}`), or an `include` from outside `dafny/`. This is a list of
what is allowed, not of what is forbidden: an attribute rd-flow does not know
is refused.
