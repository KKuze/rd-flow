# MCP server

`rd-flow mcp` is an MCP server (stdio) that lets an agent call the service
layer directly and get structured results instead of parsing CLI output.

## Setup

Claude Code, from the project you want rd-flow to work on:

```bash
claude mcp add rd-flow -- node /path/to/rd-flow/bin/rd-flow.js mcp
```

Other clients: run `node /path/to/rd-flow/bin/rd-flow.js mcp --project
/path/to/project` as a stdio server.

The server works on **one project**, fixed at startup: `--project`, else
`CLAUDE_PROJECT_DIR` (set by Claude Code), else the working directory. Tools
take no path argument, so an agent cannot reach another project through it.

## Tools

| MCP tool                  | Implemented by                     | Notes |
| ------------------------- | ---------------------------------- | ----- |
| `workflow_init`           | `installer/install.install`        | Keeps existing files unless `force`. |
| `workflow_status`         | `services/workflow.status`         | Whole project or single spec. |
| `workflow_gate`           | `services/workflow.gate`           | Read-only gate evaluation. |
| `workflow_advance`        | `services/workflow.advance`        | Gated; `force` records an override, and does not pass an open question. |
| `spec_create`             | `services/spec.createSpec`         | Fails on duplicate. |
| `spec_list`               | `services/spec.listSpecs`          |  |
| `question_add`            | `services/questions.add`           | Closes the gates from `dafny-refine` on. |
| `question_list`           | `services/questions.list`          |  |
| `question_answer`         | `services/questions.answer`        | For the user's answer, not the agent's guess. |
| `question_withdraw`       | `services/questions.withdraw`      | The reason ends up in the validation report. |
| `tla_scaffold`            | `services/tla.scaffold`            |  |
| `tla_check`               | `services/tla.runCheck`            | `skipped` if TLC is absent. |
| `dafny_scaffold`          | `services/dafny.scaffold`          | Gated. |
| `dafny_verify`            | `services/dafny.runVerify`         | `skipped` if Dafny is absent. |
| `dafny_build`             | `services/dafny.runBuild`          | Gated. |
| `implementation_scaffold` | `services/implementation.scaffold` | Gated. |
| `validate_run`            | `services/validate.runValidate`    | Closes the spec only when clean. |
| `tools_status`            | `services/tools.status`            |  |
| `tools_install`           | `services/tools.install`           | Always checksum-verified; `--skip-checksum` and `--sha256` are CLI-only. |
| `tools_uninstall`         | `services/tools.uninstall`         |  |

Names use `_` rather than `.` because some clients and model APIs only
accept letters, digits, `_` and `-`.

**Results.** Checks, the gate and validation return `ok`. A check that ran
and did not succeed (`failed`, `error`, `timeout`, `skipped`) is a normal
result with `ok: false`. A call that was refused or could not run (closed
gate, unknown spec) is an MCP tool error.

## How a call runs

Services are synchronous, and TLC can take minutes. Each call therefore runs
in its own child process, which

- keeps the server responsive to other calls,
- keeps log output off stdout, which carries the protocol,
- makes cancellation real: cancelling `tla_check` or `dafny_verify`, or
  stopping the server, kills the tool and records no verdict.

Everything else runs to completion once started, even if the client cancels,
because stopping halfway could leave partial files. Clients that request
progress get a heartbeat every 5 seconds.

## Rules for services

These keep the service layer callable from both the CLI and the server:

1. **No shared in-memory state across calls.** Every call takes a
   `projectRoot` argument.
2. **JSON-serialisable I/O.** Arguments and return values are plain data.
3. **Results are returned, not printed.** Log lines are for humans only.
4. **Idempotent where possible.** Scaffolds never overwrite existing files.

## What stays out of MCP

- Skill prose. Skills live in the agent's runtime, not the server.
- Rule files. They are part of the spec workspace, not the server.
- The artefact files themselves. The agent edits them as ordinary files;
  source of truth stays in git.
