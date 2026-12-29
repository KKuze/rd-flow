# TLA+ modelling

Goal: capture the *smallest* state machine that lets us state and check the
safety + liveness properties from `requirements.md`.

Rules:

1. State variables answer the question "what must I know to evaluate the
   invariant?" Anything beyond that is implementation detail — leave it for
   Dafny.
2. `Init` is a predicate, not a procedure.
3. `Next` is the disjunction of named actions. Name actions after what they
   *do* in the world, not how they update state.
4. Every safety property from `requirements.md` must appear in `Inv` or as a
   stand-alone invariant.
5. Fairness is opt-in: add `WF_` / `SF_` only for the action a liveness
   property depends on.
6. Constants are the model's knobs: keep them small for TLC, but make sure
   the bound is documented in `properties.md`.
7. The Dafny contract is translated from the model, so stay within what the
   translation supports: finite sets, functions, records, sequences, integers,
   strings, `IF` / `CASE` / `LET`, quantifiers over finite sets. Not `CHOOSE`,
   recursion, `INSTANCE`, or values of different types in one variable (use a
   model value or a record with a flag instead of mixing).
8. State the type of every variable in an invariant (`TypeOK`).
9. Bind what the environment decides around the action
   (`\E r \in Results : Finish(r)`): it becomes a parameter that the
   implementation must handle for every value.
10. Model what the requirements say, not what they probably mean. Where you
   have to choose, record a question (`rd-flow question add`) and model the
   reading you recommend until it is answered.

Exit condition: `Inv` references each safety requirement by name, every
liveness requirement has a TLA+ formula, and the model type-checks under
`SANY`.
