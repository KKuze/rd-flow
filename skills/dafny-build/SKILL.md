---
name: dafny-build
description: Compile a verified Dafny spec to a target language (cs, java, go, js, py, cpp, rs) and capture the emitted artefacts. Use after `dafny-prove` passes and before `implement` if you intend to consume the generated code as a reference or a library.
---

# dafny-build

## When to invoke

- Current phase is `dafny-build`.
- `rd-flow gate <name> dafny-build` reports `"ok": true`.
- The team has decided to take the Dafny-emitted code (in full or in
  part) into the implementation rather than hand-translating everything.

## Steps

1. Read `.formal/settings/rules/dafny-build.md`.
2. Decide a target with the user (`cs | java | go | js | py | cpp | rs`).
   - Default to the language already used in the surrounding codebase.
   - Confirm the target's host runtime is installed (e.g. `python3` for
     `py`, `dotnet` for `cs`, `go` for `go`).
3. Run:
   ```
   rd-flow dafny build <name> --target <target>
   ```
4. Inspect `dafny/build-report.md`:
   - `built` → tell the user where the artefacts landed
     (`.formal/specs/<name>/dafny/out/<target>/`) and advance to
     `implement`.
   - `skipped` (no dafny on PATH and no local install) → instruct the
     user to run `rd-flow tools install --tool dafny` first.
   - `error` → dafny exited 0 but emitted nothing; inspect the report.
   - `timeout` → raise `--timeout <sec>` or `timeouts.dafny_build`.
   - `failed` → surface stderr; common causes are missing target host
     toolchains (e.g. `go`, `dotnet`) or Dafny features that are not
     supported by the chosen backend.
5. If `built`, append the output path(s) to
   `implementation/mapping.md` so the `validate` phase can trace from
   spec → emitted code → final code. For `js`, add `bignumber.js` to the
   project's dependencies.

## Skipping this phase

If the team prefers a fully hand-written implementation, run
`rd-flow advance <name> implement` instead (the gate still requires a
fresh TLA+ pass and Dafny verification). Record the decision in a
one-line note in `refinement.md` so future readers know why.

## Gates and `--force`

rd-flow refuses to move a spec forward while a required check is not
passing or is **stale** (its input files, rd-flow or the tools changed after
the last run, or a question was answered since), or while a question about the
requirements is open. `--force` does not pass an open question; only an answer
from the user, or withdrawing the question, does.
Never pass `--force` on your own initiative: ask the user first, and only
after explaining which gate is closed. Overrides are recorded in
`manifest.overrides`.

## Handoff

On `built`, invoke `implement`.
