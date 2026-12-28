# rd-flow

[![CI](https://github.com/KKuze/rd-flow/actions/workflows/ci.yml/badge.svg)](https://github.com/KKuze/rd-flow/actions/workflows/ci.yml)

**Refinement-Driven Flow** — a minimum scaffold for formal-spec-driven
feature work, oriented around
*TLA+ → check → Dafny → prove → implement* rather than design/tasks docs.

This is an extensible **prototype**, not a finished product. The goal is
to lock in the right boundaries (skills / services / artefacts) so that
future work — multi-agent support, deeper tool integration —
plugs in without re-architecting.

## Install

From this repo:

```bash
cd /path/to/your/project
node /path/to/rd-flow/bin/rd-flow.js init
```

Or once published:

```bash
npx rd-flow init
```

## Quick start

```bash
rd-flow init
rd-flow spec new my-feature --title "My feature" --summary "..."
rd-flow tla scaffold my-feature
# edit .formal/specs/my-feature/tla/model.tla
rd-flow tla check my-feature          # must pass before Dafny
rd-flow dafny scaffold my-feature     # derives the contract from the model
# fill in .formal/specs/my-feature/dafny/spec.dfy
rd-flow dafny verify my-feature
# optional: emit code in the target language
rd-flow dafny build my-feature --target py
rd-flow impl scaffold my-feature
# edit .formal/specs/my-feature/implementation/mapping.md
rd-flow validate my-feature
rd-flow status my-feature
rd-flow gate my-feature                # CI-friendly: exit 1 if not ready to implement
```

Forward steps are **gated**: you can't scaffold Dafny until TLC passes,
or implement until Dafny verifies, and editing a checked file makes its
result stale until re-run. `--force` overrides a gate and records it in
`manifest.overrides`. If `tlc` / `dafny` aren't installed, the runners
record `skipped`, which never opens a gate. `rd-flow validate` closes the
spec only when every check is passing and fresh and `mapping.md` resolves,
and blocks again if the spec or the mapped code changes afterwards. `tla check`,
`dafny verify`, `dafny build` and `validate` exit 1 unless they succeed.
See `docs/workflow.md`.

What the Dafny code has to satisfy is **translated from the TLA+ model**, not
written by hand, and each `dafny verify` also compares the translation with
the steps TLC computes. A model outside the supported part of TLA+ is refused
with the position of what cannot be translated. `docs/contract.md` says what
is supported, what is proved, and what is not.

## Use from an agent (MCP)

`rd-flow mcp` is an MCP server that offers the same operations as tools:

```bash
cd /path/to/your/project
claude mcp add rd-flow -- node /path/to/rd-flow/bin/rd-flow.js mcp
```

Run `npm install` in the rd-flow checkout first. See `docs/mcp-boundaries.md`.

## Dependencies

Node >= 20 and three runtime dependencies: [`yaml`](https://www.npmjs.com/package/yaml)
for `manifest.yaml`, [`@modelcontextprotocol/server`](https://www.npmjs.com/package/@modelcontextprotocol/server)
for `rd-flow mcp`, and [`bignumber.js`](https://www.npmjs.com/package/bignumber.js), which
Dafny's compiled output needs when the contract is compared with TLC. TLA+ needs Java; Dafny
self-contained builds need nothing else. `rd-flow tools install` fetches
both with pinned SHA-256 checksums.

## Tests

```bash
npm test                # unit + integration (node:test, no toolchain needed)
npm run test:conformance  # verified Dafny spec ≡ implementation (~2.5 min)
npm run test:formal     # contract translation, with the real TLC and Dafny
npm run test:all        # everything
npm run smoke           # CLI end-to-end
npm run smoke:build
npm run smoke:tools
npm run smoke:validate
```

## CI

`.github/workflows/ci.yml` runs on every push to `main` and every PR:

| Job | What it proves |
| --- | -------------- |
| `test` (Linux node 20/22, macOS node 22) | `npm test` + all smoke tests |
| `conformance` | the verified Dafny spec, compiled to JS, computes the same answers as the real code |
| `formal` | wrong implementations and wrong translations are rejected by the real tools; re-runs TLC and Dafny on every committed spec with the pinned toolchain, rebuilds the compiled spec and checks it and the derived contract are byte-identical to the commit, re-validates closed specs, and fails if a spec was edited after its last recorded check |

`npm run verify:formal` runs the `formal` job locally (on a temp copy; the
working tree is not touched).

A PR that edits a file cited in a closed spec's `mapping.md` (for
`phase-gates`, most of `src/services/`) fails `formal` until someone checks
the rows still hold, runs `rd-flow validate <spec> --accept-code` and commits
the result.

## Layout

```
.formal/
  config.json
  settings/
    templates/     # copied from the package, project-tweakable
    rules/         # per-phase prescriptive guidance
  specs/
    <name>/
      brief.md
      requirements.md
      tla/
      dafny/
      implementation/
      manifest.yaml
      status.md
      validation-report.md
  steering/

.claude/
  skills/          # one folder per phase
```

## Self-verification (dogfooding)

rd-flow checks its own design with rd-flow. Specs live in `.formal/specs/`:

| Spec          | What it models                                         | State |
| ------------- | ------------------------------------------------------ | ----- |
| `phase-gates` | gates, staleness, automatic transitions, verdicts | TLA+ passed · contract derived · Dafny verified (86) · JS conformance · validated |

```bash
node bin/rd-flow.js init                    # regenerate ignored settings/skills
node bin/rd-flow.js tools install
node bin/rd-flow.js tla check phase-gates
```

Counter-examples TLC found are kept in each spec's `tla/properties.md` and
replayed as regression tests (`test/phase-gates.test.js`). The Dafny spec is
compiled to JS and compared with the real implementation over the full
input space (`npm run test:conformance`, needs `npm install`; fails if the
compiled spec is stale).

## Docs

- `docs/architecture.md` — three-layer design (skills / services / artefacts)
- `docs/workflow.md`     — end-to-end walkthrough
- `docs/contract.md`     — how the Dafny contract follows from the TLA+ model
- `docs/mcp-boundaries.md` — the MCP server: setup, tools, design
