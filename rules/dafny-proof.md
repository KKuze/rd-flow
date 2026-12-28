# Dafny proof

Goal: prove that `spec.dfy` meets the contract in `contract.dfy`.

Rules:

1. Run `rd-flow dafny verify <name>`.
2. If Dafny is missing, the runner records "skipped" — that is not a pass.
3. `assume`, `expect`, `{:axiom}` and other ways to skip a proof are
   refused. If something cannot be proved, either the body or the model is
   wrong, or a lemma is missing.
4. Long-running verifications: prefer splitting a method or extracting
   lemmas over raising the resource bound.
5. An error reported in `contract.dfy` means that an operation in `spec.dfy`
   promises too little (a missing `ensures`) or asks for too much (a
   `requires` the model does not give).
6. A string comparison that the prover does not get: compare lengths or one
   element in an `assert` first.
7. The proof report's stdout is the audit trail; do not hand-edit it.

Exit condition: report shows `status: verified`, and its summary says that
the contract agrees with TLC.
