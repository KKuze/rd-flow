// MCP tool table: one entry per service function, plus the JSON Schema and
// hints an agent needs to call it. No protocol code here — see server.js for
// the transport and worker.js for where `run` actually executes.
//
//   run(projectRoot, args)  → plain object, returned as structuredContent
//   killable                → safe to kill when the client cancels. Only for
//                             checks that write nothing until their tool has
//                             finished; anything else runs to completion so
//                             it can finish or roll back.

import { install } from '../installer/install.js';
import * as workflow from '../services/workflow.js';
import * as tla from '../services/tla.js';
import * as dafny from '../services/dafny.js';
import * as impl from '../services/implementation.js';
import * as validate from '../services/validate.js';
import * as tools from '../services/tools.js';
import { PASSING } from '../services/integrity.js';
import { PHASE_ORDER } from '../workflow/phases.js';

// Same rule as services/spec.js. Checked here for *every* tool because the
// name becomes a path segment and arrives from an agent.
const NAME = { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$', description: 'Spec name (kebab-case).' };
const PHASE = { type: 'string', enum: PHASE_ORDER };
const TIMEOUT = {
  type: 'number',
  exclusiveMinimum: 0,
  description: 'Overrides the timeout configured in .formal/config.json, in seconds.',
};
const FORCE_GATE = {
  type: 'boolean',
  description: 'Override a closed gate (recorded in manifest.overrides). Only when the user explicitly asked for it.',
};
const TOOL = { type: 'string', enum: ['all', 'tla', 'dafny'], description: 'Default: all.' };

const READ_ONLY = { readOnlyHint: true, openWorldHint: false };
const ADDITIVE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

const VERDICT_NOTE =
  '`ok` is true only for a successful verdict; `failed`, `error`, `timeout` and `skipped` (tool not installed) never open a gate.';

export const TOOLS = {
  workflow_init: {
    description: 'Install rd-flow into the project: .formal/ skeleton, templates, rules and agent skills. Existing files are kept unless `force` is set.',
    input: object({
      force: { type: 'boolean', description: 'Overwrite local edits to templates, rules and skills.' },
    }),
    annotations: DESTRUCTIVE,
    run: (root, { force }) => {
      const p = install(root, { force });
      return { ok: true, project_root: p.root, formal: p.formal };
    },
  },
  workflow_status: {
    description: 'Manifest and check freshness for one spec, or for every spec when `name` is omitted. `current_phase` and `next_action` say where to resume.',
    input: object({ name: NAME }),
    annotations: READ_ONLY,
    run: (root, { name }) => workflow.status(root, name),
  },
  workflow_gate: {
    description: 'Evaluate, without changing anything, whether a spec may enter a phase (default: implement). `unmet` lists what is missing.',
    input: object({ name: NAME, phase: PHASE }, ['name']),
    annotations: READ_ONLY,
    run: (root, { name, phase }) => workflow.gate(root, name, phase),
  },
  workflow_advance: {
    description: 'Move a spec to a phase. Refused when the gate for that phase is closed.',
    input: object({ name: NAME, phase: PHASE, force: FORCE_GATE }, ['name', 'phase']),
    annotations: DESTRUCTIVE,
    run: (root, { name, phase, force }) => workflow.advance(root, name, phase, { force }),
  },
  spec_create: {
    description: 'Create a spec workspace (brief, requirements, manifest). Fails if the spec exists.',
    input: object({ name: NAME, title: { type: 'string' }, summary: { type: 'string' } }, ['name']),
    annotations: ADDITIVE,
    run: (root, { name, title, summary }) => workflow.createSpec(root, name, { title, summary }),
  },
  spec_list: {
    description: 'List spec names.',
    input: object({}),
    annotations: READ_ONLY,
    run: (root) => ({ specs: workflow.specs(root) }),
  },
  tla_scaffold: {
    description: 'Write the TLA+ templates (model.tla, model.cfg, properties.md) for a spec. Existing files are kept.',
    input: object({ name: NAME }, ['name']),
    annotations: ADDITIVE,
    run: (root, { name }) => tla.scaffold(root, name),
  },
  tla_check: {
    description: `Model-check tla/model.tla with TLC and record the verdict. May take minutes. ${VERDICT_NOTE} Details are in the file at \`report\`.`,
    input: object({ name: NAME, timeout_seconds: TIMEOUT }, ['name']),
    annotations: ADDITIVE,
    killable: true,
    run: (root, { name, timeout_seconds: timeout }) =>
      withOk(tla.runCheck(root, name, { timeout }), PASSING.tla),
  },
  dafny_scaffold: {
    description: 'Write the Dafny templates for a spec. Needs a fresh passing TLA+ check. Existing files are kept.',
    input: object({ name: NAME, force: FORCE_GATE }, ['name']),
    annotations: ADDITIVE,
    run: (root, { name, force }) => dafny.scaffold(root, name, { force }),
  },
  dafny_verify: {
    description: `Verify dafny/spec.dfy and record the verdict. May take minutes. ${VERDICT_NOTE} Details are in the file at \`report\`.`,
    input: object({ name: NAME, timeout_seconds: TIMEOUT }, ['name']),
    annotations: ADDITIVE,
    killable: true,
    run: (root, { name, timeout_seconds: timeout }) =>
      withOk(dafny.runVerify(root, name, { timeout }), PASSING.dafny),
  },
  dafny_build: {
    description: `Compile the verified Dafny spec to a target language, replacing earlier output for that target. Needs fresh TLA+ and Dafny checks. ${VERDICT_NOTE}`,
    input: object(
      { name: NAME, target: { type: 'string', enum: dafny.BUILD_TARGETS }, timeout_seconds: TIMEOUT, force: FORCE_GATE },
      ['name', 'target'],
    ),
    annotations: DESTRUCTIVE,
    run: (root, { name, target, timeout_seconds: timeout, force }) =>
      withOk(dafny.runBuild(root, name, { target, timeout, force }), PASSING.dafny_build),
  },
  implementation_scaffold: {
    description: 'Write implementation/plan.md and mapping.md for a spec. Needs fresh TLA+ and Dafny checks. Existing files are kept.',
    input: object({ name: NAME, force: FORCE_GATE }, ['name']),
    annotations: ADDITIVE,
    run: (root, { name, force }) => impl.scaffold(root, name, { force }),
  },
  validate_run: {
    description: 'Check that every artefact exists, both checks are passing and fresh, mapping.md resolves, and the mapped code has not changed since the spec was last closed; write validation-report.md. Closes the spec only when `blockers` is empty.',
    input: object(
      {
        name: NAME,
        advance: { type: 'boolean', description: 'Set false to report without changing the phase. Default: true.' },
        accept_code: {
          type: 'boolean',
          description: 'Confirm that mapped code reported as changed still realises the spec. Only after re-reading each changed file against its mapping.md rows.',
        },
      },
      ['name'],
    ),
    annotations: ADDITIVE,
    run: (root, { name, advance, accept_code: acceptCode }) =>
      withOk(validate.runValidate(root, name, { advance, acceptCode }), 'passed'),
  },
  tools_status: {
    description: 'Which of TLA+ / Dafny rd-flow has installed under .formal/tools, and at which version.',
    input: object({}),
    annotations: READ_ONLY,
    run: (root) => tools.status(root),
  },
  tools_install: {
    description: 'Download TLA+ and/or Dafny into .formal/tools (SHA-256 verified). TLA+ needs Java on PATH.',
    input: object({
      tool: TOOL,
      tla_version: { type: 'string', pattern: '^[0-9A-Za-z.-]+$' },
      dafny_version: { type: 'string', pattern: '^[0-9A-Za-z.-]+$' },
      force: { type: 'boolean', description: 'Replace an installed version.' },
    }),
    annotations: { ...DESTRUCTIVE, openWorldHint: true },
    run: (root, { tool, tla_version: tlaVersion, dafny_version: dafnyVersion, force }) =>
      tools.install(root, { tool, tlaVersion, dafnyVersion, force }),
  },
  tools_uninstall: {
    description: 'Remove TLA+ and/or Dafny files that rd-flow installed under .formal/tools.',
    input: object({ tool: TOOL }),
    annotations: DESTRUCTIVE,
    run: (root, { tool }) => tools.uninstall(root, { tool }),
  },
};

function object(properties, required = []) {
  return { type: 'object', properties, required, additionalProperties: false };
}

function withOk(result, passing) {
  return { ok: result.status === passing, ...result };
}
