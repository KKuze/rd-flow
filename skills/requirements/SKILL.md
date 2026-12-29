---
name: requirements
description: Drive the requirements phase of an rd-flow spec. Use after `discovery` has created or selected a spec and `requirements.md` still has placeholders.
---

# requirements

## When to invoke

- `manifest.yaml.current_phase` is `discovery` or `requirements`.
- `requirements.md` or `brief.md` still has lines from the template.

## Steps

1. Read `.formal/settings/rules/requirements.md`.
2. Open `requirements.md` for the active spec.
3. Elicit and write down, in order:
   - functional + non-functional requirements,
   - candidate invariants (safety),
   - candidate liveness properties,
   - acceptance criteria.
   Fill in `brief.md` as well. Delete template lines that do not apply:
   `rd-flow validate` blocks on every one that is left.
4. Go through "Finding the questions" in the rule file and record each one:
   ```
   rd-flow question add <name> --ask "..." --example "..." \
       --option "..." --option "..." [--recommend <n>]
   ```
5. If any question is open, show the user all of them with their examples
   and options (`rd-flow question list <name>`), and **stop until they
   answer**. Never answer on their behalf. Record what they say:
   ```
   rd-flow question answer <name> Q1 --text "..." --by <who>
   ```
   and write each answer into `requirements.md` with its id. If they want
   the model explored first, you can go on through `tla-check`; the gates
   after it stay closed.
6. Look again: an answer often raises the next question.
7. Once the exit condition in the rule file is met, advance:
   ```
   rd-flow advance <name> tla-model
   ```

## Handoff

Tell the user to invoke the `tla-model` skill next, or simply run
`rd-flow tla scaffold <name>` to start.
