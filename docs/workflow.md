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

Re-run with `--force` to overwrite local edits.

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
| requirements   | `requirements` | (edit `requirements.md`)                         |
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
Skip with `rd-flow advance <name> implement` if hand-translating from the
Dafny spec. The emitted artefacts land under
`.formal/specs/<name>/dafny/out/<target>/` and a `build-report.md` is
written alongside the proof report.

Each `tla check` / `dafny verify` / `dafny build` updates `manifest.yaml`
and regenerates `status.md`.

### Check verdicts

| Verdict                       | Meaning                                                        |
| ----------------------------- | -------------------------------------------------------------- |
| `passed` / `verified` / `built` | Success. TLC must print *"No error has been found"*; Dafny must print its verifier tally with at least 1 verified and 0 errors; build must emit files. |
| `failed`                      | The tool ran and found a problem (property violation, proof obligation not discharged, build failure), or Dafny found nothing to prove. |
| `error`                       | The tool could not do its job (parse/resolution error, crash, unexpected output). |
| `timeout`                     | Killed after the configured timeout.                           |
| `skipped`                     | Tool not installed. The phase is **incomplete**, not passed.   |

Any verdict other than success makes the command exit 1, so scripts and CI
stop there. The report and `manifest.yaml` are written either way.

Each run records the exit code, duration, and a SHA-256 of its input files
(`model.tla` + `model.cfg` for TLA+, `spec.dfy` for Dafny) in
`manifest.yaml`.

### Gates and staleness

A check result only counts while its inputs are unchanged. Editing
`model.tla` after a passing run makes the TLA+ result **stale**.
`rd-flow status <name>` reports `checks.<check>.stale` live; `status.md`
shows the staleness as of its last render.

Forward transitions are gated:

| Entering                                   | Requires (passing *and* fresh) |
| ------------------------------------------ | ------------------------------ |
| `dafny-refine`, `dafny-prove`              | TLA+                           |
| `dafny-build`, `implement`, `validate`     | TLA+ and Dafny                 |

`dafny scaffold`, `dafny build`, `impl scaffold` and `advance` refuse to
proceed through a closed gate. `--force` overrides it and appends an entry
to `manifest.overrides` (also shown in `status.md`). Running a check is
never gated.

For CI or a pre-merge hook:

```
rd-flow gate <name> [<phase>]   # prints JSON; exit 1 if closed (default phase: implement)
```

### manifest.yaml schema

`manifest.yaml` carries `schema_version` (currently **2**) and is parsed
with a real YAML parser and validated on every read. Older manifests
(no `schema_version`, written by rd-flow before stage 2) are migrated in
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

Validation is the only phase that *refuses* to advance. It runs five
families of check and writes `validation-report.md`:

1. **Artefact presence** — every phase before `validate` left its file
   behind (`brief.md`, `requirements.md`, `tla/model.tla`, `tla/model.cfg`,
   `dafny/spec.dfy`, `implementation/plan.md`, `implementation/mapping.md`).
2. **Gates** — `checks.tla` is `passed` and `checks.dafny` is `verified`.
   Every other verdict (`pending`, `failed`, `error`, `timeout`,
   `skipped`) blocks. `dafny_build` is optional: it blocks only when an
   attempted build ended `failed` / `error` / `timeout`.
3. **Freshness** — a check whose recorded input hash no longer matches
   the files it checked is stale and blocks until re-run (see *Gates and
   staleness* above). Content hashes, not mtimes, so `git checkout` or a
   fresh clone does not invalidate a result.
4. **Mapping** — each row of `mapping.md` is resolved on both sides. The
   left column (`tla/model.tla::Inv`) must name a file inside the spec
   directory, and the symbol after `::` must appear in it. The right column
   (`src/ledger.js:42`) must name a file relative to the project root, and
   the line number, if given, must be within it. Unfilled template cells
   like `(file:lineno)` count as blockers.
5. **Mapped code** — closing a spec records a hash of every file in the
   right column (`checks.validation.code_hashes`). If one of them changes
   later, `rd-flow status` lists it under `checks.validation.changed_code`
   and validation blocks: rd-flow cannot tell whether the new code still
   realises the spec. Check the rows it names, then run
   `rd-flow validate <name> --accept-code` to confirm and record the new
   code. Whole files are compared, so unrelated edits to a mapped file also
   ask for confirmation. A spec closed before rd-flow recorded these hashes
   gets them the next time it validates.

Findings land on `manifest.yaml.blockers`; `current_phase` only becomes
`validate` when that list is empty. The command exits 1 when blocked.

| Flag           | Effect                                              |
| -------------- | --------------------------------------------------- |
| `--accept-code` | confirm that changed mapped code still realises the spec |
| `--no-advance` | run the checks and report, but never change the phase or the recorded code hashes |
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
- **Idempotent.** Re-running `install` with the same version is a no-op.
  Same-tool different-version requires `--force`.
- **Transactional.** Any failure during install rolls back every file or
  directory we created in that call. The install log (`install-log.json`)
  is only updated on success.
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
