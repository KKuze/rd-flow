# Requirements phase

Goal: produce a `requirements.md` that downstream phases can refine without
guessing.

Rules:

1. Every requirement names a *behaviour*, not a UI element.
2. Distinguish three lists: invariants (safety), liveness, acceptance.
3. Invariants must be statable as a single sentence; if not, split.
4. Do not pick a reading. Wherever the request can be read in more than one
   way and the readings behave differently, record a question with
   `rd-flow question add`; see below. Gates from `dafny-refine` on stay closed
   until every question is settled, and `--force` does not pass them.
5. Carry each answer into `requirements.md` with its id (`Q1`). `rd-flow
   validate` blocks until every answered question is cited there. An answer
   also makes the TLA+ result stale: change the model if the answer calls for
   it, then run `rd-flow tla check` again.

## Finding the questions

Take every operation the request names and ask, for each rule and each other
operation:

- What happens when it is done twice, or again after it was undone, returned
  or cancelled?
- What happens to it when another operation comes in between, or at the same
  time?
- Who may do it, and may the same person do both halves?
- What happens exactly at the limit, with zero, and with nothing there?
- What does the request leave unsaid that the code will have to decide
  anyway? If you would mention it as an assumption afterwards, it is a
  question now.

Contradictions count too: a rule that holds only if an operation the request
describes is refused.

## Writing a question

- **Example**: concrete steps with values, ending where the readings differ:
  "Sato approves, it is returned, Tanaka edits and resubmits it, Sato
  approves." The person must be able to answer without knowing the model.
- **Options**: what happens in that example under each reading.
- One decision per question, in the language of the person who answers.
- No questions about how to build it, or whose answer changes nothing that can
  be observed.

The answer comes from the person who owns the requirement. Do not record your
own guess as an answer, not even the recommended option.

Exit condition: the requirements doc has at least one safety invariant and
one acceptance criterion, no `(fill in)` placeholders remain, and every
question found so far is recorded. Answers may still be outstanding: modelling
can start, and often raises further questions.
