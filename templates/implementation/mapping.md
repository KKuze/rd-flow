# Spec → code mapping — {{spec_name}}

| Spec artefact                | Code location          | Notes |
| ---------------------------- | ---------------------- | ----- |
| `tla/model.tla::Inv`         | (file:lineno)          |       |
{{operation_rows}}

Update this table whenever a verified obligation is realised in code. The
validate phase uses it as the checklist for "is the implementation
faithful to the spec?"

`rd-flow validate <name>` resolves both columns, so keep to the format:

- **Spec artefact** — `<path-inside-this-spec-dir>::<symbol>`. The
  `::<symbol>` suffix is optional, but when present the symbol must
  actually occur in the file, outside comments. Every operation of the
  contract needs a row with its symbol.
- **Code location** — `<path-from-project-root>:<line>` or
  `<path-from-project-root>::<symbol>`, e.g. `src/ledger.js:42` or
  `src/ledger.js::withdraw`. A file alone is not enough. The line must have
  something on it; the symbol must occur in the file. It has to be code of this project, not a part of
  the specification (`dafny/out/` counts as code).

What the check cannot see: whether a row is true, whether the code it cites
relies on files that no row mentions, and whether every requirement is
covered. That is what you confirm by closing the spec.

Rows still carrying the `(file:lineno)` placeholder are reported as
blockers, so a freshly scaffolded mapping never validates.
