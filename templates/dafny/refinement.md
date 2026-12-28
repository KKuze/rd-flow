# Refinement notes — {{spec_name}}

A prose companion to `spec.dfy`. What the operations must satisfy is derived
from the TLA+ model (`model.dfy`, `contract.dfy`); this file says how the
implementation represents things and why that is right.

## Representation

| TLA+ variable | Dafny construct | Notes |
| ------------- | --------------- | ----- |
| (e.g. `state`) | `State.state`  | as in the model, or your own type and the function that relates them |

## Choices the model leaves open

- (where an action allows several next states: which one is taken, and why)

## Left outside this spec

- (what the model does not cover, and what checks it instead)
