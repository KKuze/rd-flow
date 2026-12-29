# Workflow

End-to-end walkthrough for a single spec.

## 1. Install once per project

```
rd-flow init
```

Creates:

- `.formal/settings/templates/` — copied from the package
- `.formal/settings/rules/`     — copied from the package
- `.formal/specs/`              — empty, ready for new specs
- `.formal/steering/`           — optional, project-wide notes
- `.claude/skills/`             — agent-facing skill briefs
- `.formal/config.json`         — bookkeeping

The templates in `.formal/settings/templates/` are the ones new documents are
made from; edit them to suit the project. Where one is missing, the package's is
used.

Run `init` again after an update of rd-flow. It keeps every file that is there
and lists those that differ from its own version, because you edited them or
because they are from an older one; it cannot tell which. `--force` replaces
them, edits included. While old files are kept, `rd_flow_version` in
`config.json` stays as it was. Files that a newer version no longer ships are
not reported.

## 2. Create a spec

```
rd-flow spec new payment-finality --title "Atomic payment finality" \
    --summary "Two-phase commit between ledger and wallet."
```

Produces a spec workspace with `brief.md`, `requirements.md`,
`manifest.yaml`, and `status.md`.

## 3. Work the phases

| Phase          | Skill          | CLI                                              |
| -------------- | -------------- | ------------------------------------------------ |
| requirements   | `requirements` | (edit `requirements.md`), `rd-flow question add` |
| tla-model      | `tla-model`    | `rd-flow tla scaffold <name>`                    |
| tla-check      | `tla-check`    | `rd-flow tla check <name>`                       |
| dafny-refine   | `dafny-refine` | `rd-flow dafny scaffold <name>`                  |
| dafny-prove    | `dafny-prove`  | `rd-flow dafny verify <name>`                    |
| dafny-build\*  | `dafny-build`  | `rd-flow dafny build <name> --target <lang>`     |
| implement      | `implement`    | `rd-flow impl scaffold <name>`                   |
| validate       | `validate`     | `rd-flow validate <name>`                        |

Note: TLC requires the module name to match the file name, so
`model.tla` always declares `MODULE model`.

\* `dafny-build` is **optional**. Targets: `cs | java | go | js | py | cpp | rs`.
`dafny scaffold` and `dafny verify` derive the contract from the TLA+ model
(`dafny/model.dfy`, `dafny/contract.dfy`); you write `dafny/spec.dfy`. See
`contract.md`.

Skip the build with `rd-flow advance <name> implement` if hand-translating from the
Dafny spec. The emitted artefacts land under
`.formal/specs/<name>/dafny/out/<target>/` and a `build-report.md` is
written alongside the proof report. Code generated for JavaScript needs
`bignumber.js` where it runs; add it to your project. Building does not need it.

`tla check` passes only if there was something to check: a reachable state, an
invariant or property, and every action of `Next` happened at least once. An
action that never happens (its guard cannot be true, or the constants are too
small) fails the run and is named; correct it, enlarge the constants, or remove
the action. This does not notice a branch inside an action that is never taken,
nor an invariant that is true for a trivial reason.

It also says when no Dafny contract could be derived from the model, though TLC
found no error: TLA+ outside the [supported subset](contract.md), a constant
whose value does not fit its inferred type, or a model value named like a
definition. The verdict stays `passed`, but `dafny scaffold` would stop there.

Each `tla check` / `dafny verify` / `dafny build` updates `manifest.yaml`
and regenerates `status.md`.

### Check verdicts

| Verdict                       | Meaning                                                        |
| ----------------------------- | -------------------------------------------------------------- |
| `passed` / `verified` / `built` | Success. TLC must print *"No error has been found"*, with no state left unexplored; Dafny must print its verifier tally with at least 1 verified and 0 errors, and the contract must agree with TLC; build must emit files. |
| `failed`                      | The tool ran and found a problem (property violation, proof obligation not discharged, build failure), or it checked nothing: no reachable state, no INVARIANT or PROPERTY in `model.cfg`, nothing to prove. Also a construct in `dafny/` that bypasses proof, or a contract that differs from TLC. |
| `error`                       | The tool could not do its job (parse/resolution error, crash, unexpected output, a TLC run that stopped early, a model outside the supported TLA+ subset). |
| `timeout`                     | Killed after the configured timeout.                           |
| `skipped`                     | Tool not installed. The phase is **incomplete**, not passed.   |

Any verdict other than success makes the command exit 1, so scripts and CI
stop there. The report and `manifest.yaml` are written either way.

Each run records the exit code, duration, and a SHA-256 of its input files in
`manifest.yaml`: every `.tla` / `.cfg` in `tla/` for TLA+; those and every
`.dfy` in `dafny/` for `dafny verify`, whose contract comes from the model; the
`.dfy` files for `dafny build`. It also records what gave the result
(`checks.<check>.tools`): a hash of the rd-flow sources that decide the check,
and the versions of the TLA+ tools and Dafny.

### Questions about the requirements

Where a request can be read in more than one way, the author records a
question instead of picking a reading:

```
rd-flow question add approval \
    --ask "May the same person approve again after the request was returned?" \
    --example "Sato approves, it is returned and resubmitted, Sato approves" \
    --option "Yes: the request is approved" \
    --option "No: another person has to approve" --recommend 2
rd-flow question list approval
rd-flow question answer approval Q1 --text "No, another person" --by accounting
rd-flow question withdraw approval Q2 --reason "same as Q1"
```

- The example and at least two options are required, so that the person who
  decides can do so without reading the model.
- While a question is open, every gate from `dafny-refine` on is closed, also
  for `--force`, and `validate` is blocked. Writing and checking the TLA+ model stays possible: a
  counter-example is often the best example for a question.
- An answer makes earlier TLA+ results stale, also that of a run in progress,
  even if the model stays as it is: it was checked before the answer was known.
  Update the model if needed and run `tla check` again. The Dafny result stays
  as long as the model does. Withdrawing a question changes nothing.
- A settled question cannot be changed. If the decision changes, add a new one.
- `validate` also blocks until `requirements.md` cites the id of every
  answered question, and lists withdrawn ones in its report.
- Questions are kept in `manifest.yaml` and shown in `status.md`. `--by` is
  committed with them; a role is enough.

What this does not do: rd-flow cannot notice an ambiguity that nobody asked
about (`validate` notes when a spec has no question at all), cannot tell
whether an answer came from a person, and does not check that model and code
follow the answer beyond what the invariants say.

### Gates and staleness

A check result only counts while its inputs are unchanged. Editing
`model.tla` after a passing run makes the TLA+ result **stale**, and the Dafny
result with it. So does a change of the tools: after an update of rd-flow that
touches how a check decides, or of TLC or Dafny, earlier results are stale until
the check is run again. A pass given by a version with a hole in it does not
outlive the fix. Not noticed are a different Java, and tools found on `PATH`
instead of `.formal/tools/`; where a tool is not installed, its version is not
compared.
`rd-flow status <name>` reports `checks.<check>.stale`, and why, live; `status.md`
shows the staleness as of its last render. Without a name it lists every spec;
one whose manifest cannot be read has `error` instead, and the exit code is 1.

Forward transitions are gated:

| Entering                                   | Requires (passing *and* fresh) |
| ------------------------------------------ | ------------------------------ |
| `dafny-refine`, `dafny-prove`              | TLA+                           |
| `dafny-build`, `implement`, `validate`     | TLA+ and Dafny                 |

All of them also need every question to be settled.

`validate` is entered by `rd-flow validate` only. `advance` refuses it, also
with `--force`.

`dafny scaffold`, `dafny build`, `impl scaffold` and `advance` refuse to
proceed through a closed gate. `--force` overrides one that a check keeps
closed, never one that waits for an answer, and appends an entry
to `manifest.overrides` (also shown in `status.md` and
`validation-report.md`). Running a check is
never gated.

The scaffolds create what is missing and move the phase forward only. Run again
in a later phase, they leave phase and results as they are, and a closed spec
stays closed. To go back on purpose, use `advance`.

For CI or a pre-merge hook:

```
rd-flow gate <name> [<phase>]   # prints JSON; exit 1 if closed (default phase: implement)
```

### manifest.yaml schema

`manifest.yaml` carries `schema_version` (currently **4**) and is parsed
with a real YAML parser and validated on every read. Older manifests
(versions 2 and 3, or no `schema_version` at all) are migrated in
memory and rewritten in the new form on the next update. A manifest from
a newer rd-flow is refused instead of being downgraded. Hand edits are
fine; a typo such as an unknown phase or status is reported with the
file and the offending key.

Updates take a per-spec lock (`manifest.yaml.lock`) and replace the file
atomically, so checks running in parallel shells cannot drop each other's
results. A lock left by a crashed process is reclaimed automatically.

### Timeouts

Defaults (seconds) live in `.formal/config.json` and survive `rd-flow init`:

```json
"timeouts": { "tla": 600, "dafny_verify": 300, "dafny_build": 600 }
```

Override per run with `--timeout <sec>` on `tla check`, `dafny verify`, and
`dafny build`.

## 3b. Close the spec

```
rd-flow validate <name>
```

Validation is the only phase that *refuses* to advance. It runs seven
families of check and writes `validation-report.md`:

1. **Artefact presence** — every phase before `validate` left its file
   behind (`brief.md`, `requirements.md`, `tla/model.tla`, `tla/model.cfg`,
   `dafny/spec.dfy`, `dafny/model.dfy`, `dafny/contract.dfy`,
   `implementation/plan.md`, `implementation/mapping.md`).
2. **Filled in** — `brief.md`, `requirements.md` and `plan.md` have no line
   left as the template had it: an empty list item (`- F1.`), a label with
   nothing after it, or only text in parentheses. Write it or delete it.
   Something other than the template has to remain.
3. **Gates** — `checks.tla` is `passed` and `checks.dafny` is `verified`.
   Every other verdict (`pending`, `failed`, `error`, `timeout`,
   `skipped`) blocks. `dafny_build` is optional and matters only when a row of
   `mapping.md` cites code under `dafny/out/<target>/`: then the last build has
   to be for that target, `built`, and not stale. One target per spec can be
   used this way. If no row cites generated code, a failed or stale build is a
   note. rd-flow does not see code that merely imports the output, so give the
   output a row of its own.
4. **Freshness** — a check whose recorded input hash no longer matches
   the files it checked, or that ran with other tools, is stale and blocks until re-run (see *Gates and
   staleness* above). Content hashes, not mtimes, so `git checkout` or a
   fresh clone does not invalidate a result.
5. **Questions** — every question is settled, and `requirements.md` cites
   every answered one.
6. **Mapping** — each row of `mapping.md` is resolved on both sides. The
   left column (`tla/model.tla::Inv`) must name a file inside the spec
   directory, and the symbol after `::` must appear in it outside comments. The right column
   (`src/ledger.js:42` or `src/ledger.js::withdraw`) must name a place in a
   file relative to the project root that is not part of this or another
   specification (this one's `dafny/out/` is code). A file alone is not enough: the line must
   have a letter or digit on it, or the symbol must occur in the file, comments
   included. Unfilled template cells
   like `(file:lineno)` count as blockers. Every operation of the contract
   needs a row.
7. **Unchanged since closing** — closing a spec records a hash of every file
   in the right column (`checks.validation.code_hashes`) and of
   `requirements.md`, the TLA+ files and the Dafny files you write
   (`spec_hashes`). If one of them changes later, or a file joins or leaves
   the mapping, `rd-flow status` lists it under
   `checks.validation.changed_since_closed` and validation blocks: rd-flow
   cannot tell whether code and spec still belong together. Check what the
   change affects, then run `rd-flow validate <name> --accept-code` to
   confirm and record the new state. Whole files are compared, so unrelated
   edits also ask for confirmation. The first validation after upgrading from
   an rd-flow that recorded only the code asks once.

What stays a judgement of yours, because no check here can make it: whether a
row is true, whether the code it cites relies on files no row mentions, and
whether every requirement is covered by the model and the mapping. A row can
point at a real line that has nothing to do with the spec, and a requirement can
be filled in with nonsense.

Findings land on `manifest.yaml.blockers`; `current_phase` only becomes
`validate` when that list is empty. The command exits 1 when blocked. A spec
that is edited later stays in that phase; `closed` in `rd-flow status` says
whether it still counts as closed. Moving it to another phase reopens it.

| Flag           | Effect                                              |
| -------------- | --------------------------------------------------- |
| `--accept-code` | confirm that spec and mapped code still belong together after a change to either |
| `--no-advance` | run the checks and report, but never change the phase or the recorded hashes |
| `--json`       | print the structured result instead of a summary     |
| `--strict`     | no effect; kept for scripts written when a blocked run exited 0 |

## 4. Resume

```
rd-flow status <name>
```

Prints the manifest. Whatever `current_phase` says is where you pick up.

## 5. Missing tooling

If `tlc` or `dafny` is not on PATH, the runner records `status: skipped`
in the report and manifest. Treat that as "phase incomplete" — install
the tool and re-run. The gates enforce this: a `skipped` check never
opens a gate.

## 6. Provisioning TLA+ / Dafny

`rd-flow` ships a small installer that drops the upstream releases under
`.formal/tools/` without touching the system:

```
rd-flow tools install                # both tools, default versions
rd-flow tools install --tool tla
rd-flow tools install --tool dafny --dafny-version 4.9.1
rd-flow tools install --force        # overwrite an existing install
rd-flow tools install --tool tla --tla-version 1.8.0 --sha256 <hex>
rd-flow tools install --tool tla --tla-version 1.8.0 --skip-checksum
rd-flow tools status                 # JSON status of both tools
rd-flow tools uninstall              # remove what we wrote, untouched if nothing tracked
rd-flow tools uninstall --tool tla
```

Properties:

- **Project-local.** Installs land in `.formal/tools/{tla,dafny,bin}/`.
  `tla check` / `dafny verify` prefer wrappers in `.formal/tools/bin/`
  before falling back to PATH, so once tools are installed the rest of
  the workflow "just works".
- **Idempotent.** Re-running `install` with the same version is a no-op,
  unless files of it are missing; then it is installed again.
  Same-tool different-version requires `--force`.
- **Transactional.** A new version is downloaded, verified and unpacked before
  the old one is touched. If anything fails, the old one stays in place. Files
  rd-flow did not install are neither overwritten nor removed.
- **Movable.** The install log (`install-log.json`) names files relative to
  `.formal/tools/`, so `uninstall` works after the project was moved. If it
  cannot remove a file, it says `incomplete` and exits 1.
- **Checksum-verified.** Every download is SHA-256 checked before it is
  used; a mismatch rolls the install back. The expected value comes from,
  in order: `--sha256` (must agree with a pin if one exists), a checksum
  pinned in `src/services/tools.js`, the digest GitHub publishes for the
  release asset, or — only with `--skip-checksum` — nothing. Versions with
  none of these are refused. `install-log.json` records `sha256` and
  `checksum_source` (`pinned | user | github-digest | unverified`).
- **Reproducible defaults.** TLA+ defaults to **1.7.4** (TLC 2.19).
  Upstream's `v1.8.0` tag is re-uploaded by every nightly build, so the
  same version number yields different jars over time; it can still be
  installed with `--sha256` or via its GitHub digest. Dafny defaults to
  4.9.1. Both defaults have pinned checksums for every supported platform.
- **Java / .NET prerequisites.** TLA+ needs Java on PATH (`brew install
  openjdk`). Recent Dafny self-contained builds ship the .NET runtime;
  the installer warns if `dotnet` is missing but does not block.
