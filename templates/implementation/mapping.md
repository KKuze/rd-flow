# Spec → code mapping — {{spec_name}}

| Spec artefact                | Code location          | Notes |
| ---------------------------- | ---------------------- | ----- |
| `tla/model.tla::Inv`         | (file:lineno)          |       |
| `dafny/spec.dfy::Step`       | (file:lineno)          |       |

Update this table whenever a verified obligation is realised in code. The
validate phase uses it as the checklist for "is the implementation
faithful to the spec?"

`rd-flow validate <name>` resolves both columns, so keep to the format:

- **Spec artefact** — `<path-inside-this-spec-dir>::<symbol>`. The
  `::<symbol>` suffix is optional, but when present the symbol must
  actually occur in the file.
- **Code location** — `<path-from-project-root>[:<line>]`, e.g.
  `src/ledger.js:42`. The line number is optional; when present it must
  be within the file.

Rows still carrying the `(file:lineno)` placeholder are reported as
blockers, so a freshly scaffolded mapping never validates.
