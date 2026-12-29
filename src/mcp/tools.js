// MCP tool table: one entry per service function, plus the JSON Schema and
// hints an agent needs to call it. No protocol code here — see server.js for
// the transport and worker.js for where `run` actually executes.
//
//   run(projectRoot, args)  → plain object, returned as structuredContent
//   killable                → safe to kill when the client cancels. Only for
//                             checks that record no verdict until their tools have
//                             finished (dafny_verify may already have rewritten
//                             the generated files, which is harmless); anything else runs to completion so
//                             it can finish or roll back.

import { install } from '../installer/install.js';
import * as workflow from '../services/workflow.js';
import * as tla from '../services/tla.js';
import * as dafny from '../services/dafny.js';
import * as impl from '../services/implementation.js';
import * as validate from '../services/validate.js';
import * as questions from '../services/questions.js';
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
  description: 'Override a gate that a check keeps closed (recorded in manifest.overrides); an open question cannot be overridden. Only when the user explicitly asked for it.',
};
const QUESTION_ID = { type: 'string', pattern: '^Q[1-9][0-9]*$', description: 'Question id, e.g. Q1.' };
const TOOL = { type: 'string', enum: ['all', 'tla', 'dafny'], description: 'Default: all.' };

const READ_ONLY = { readOnlyHint: true, openWorldHint: false };
const ADDITIVE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

const VERDICT_NOTE =
  '`ok` is true only for a successful verdict; `failed`, `error`, `timeout` and `skipped` (tool not installed) never open a gate.';

export const TOOLS = {
  workflow_init: {
    description: 'Install rd-flow into the project: .formal/ skeleton, templates, rules and agent skills. Existing files are kept unless `force` is set; `kept_but_different` lists those that are not what this version of rd-flow ships (edited, or older).',
    input: object({
      force: { type: 'boolean', description: 'Overwrite local edits to templates, rules and skills.' },
    }),
    annotations: DESTRUCTIVE,
    run: (root, { force }) => {
      const p = install(root, { force });
      return { ok: true, project_root: p.root, formal: p.formal, kept_but_different: p.outdated };
    },
  },
  workflow_status: {
    description: 'Manifest and check freshness for one spec, or for every spec when `name` is omitted. `current_phase` and `next_action` say where to resume. A spec that cannot be read has `error` instead.',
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
    description: 'Move a spec to a phase. Refused when the gate for that phase is closed, and always for `validate`, which only validate_run enters.',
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
  question_add: {
    description: 'Record a question about a requirement that can be read in more than one way, instead of picking a reading. Gates from dafny-refine on stay closed until it is settled, also with `force`. Then show it to the user and wait.',
    input: object(
      {
        name: NAME,
        question: { type: 'string', minLength: 1, description: 'What has to be decided, in the language and terms of the user.' },
        example: { type: 'string', minLength: 1, description: 'A concrete sequence of operations, with values, whose outcome depends on the answer.' },
        options: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 2, description: 'The possible readings, each with the outcome it gives in the example.' },
        recommended: { type: 'integer', minimum: 1, description: 'Number of the option you would pick, counted from 1.' },
      },
      ['name', 'question', 'example', 'options'],
    ),
    annotations: ADDITIVE,
    run: (root, { name, ...q }) => questions.add(root, name, q),
  },
  question_list: {
    description: 'Questions of a spec with their examples, options and answers. `open` counts those waiting for an answer.',
    input: object({ name: NAME }, ['name']),
    annotations: READ_ONLY,
    run: (root, { name }) => questions.list(root, name),
  },
  question_answer: {
    description: 'Record the answer the user gave to a question. Never answer on their behalf: a guess recorded here lets the work go on. Earlier TLA+ results become stale: update the model if the answer changes it, and run tla_check again.',
    input: object(
      {
        name: NAME,
        id: QUESTION_ID,
        answer: { type: 'string', minLength: 1, description: 'What the user decided.' },
        by: { type: 'string', minLength: 1, description: 'Who answered: a name or a role.' },
      },
      ['name', 'id', 'answer', 'by'],
    ),
    annotations: ADDITIVE,
    run: (root, { name, id, answer, by }) => questions.answer(root, name, id, { answer, by }),
  },
  question_withdraw: {
    description: 'Close a question that no longer needs an answer, e.g. a duplicate or one the requirements turned out to settle. Not a way around an unanswered one; the reason is listed in the validation report.',
    input: object({ name: NAME, id: QUESTION_ID, reason: { type: 'string', minLength: 1 } }, ['name', 'id', 'reason']),
    annotations: ADDITIVE,
    run: (root, { name, id, reason }) => questions.withdraw(root, name, id, { reason }),
  },
  tla_scaffold: {
    description: 'Write the TLA+ templates (model.tla, model.cfg, properties.md) for a spec. Existing files are kept, and a spec in a later phase stays there.',
    input: object({ name: NAME }, ['name']),
    annotations: ADDITIVE,
    run: (root, { name }) => tla.scaffold(root, name),
  },
  tla_check: {
    description: `Model-check tla/model.tla with TLC and record the verdict. An action that never happens fails it. May take minutes. \`summary\` also says when no Dafny contract could be derived from the model. ${VERDICT_NOTE} Details are in the file at \`report\`.`,
    input: object({ name: NAME, timeout_seconds: TIMEOUT }, ['name']),
    annotations: ADDITIVE,
    killable: true,
    run: (root, { name, timeout_seconds: timeout }) =>
      withOk(tla.runCheck(root, name, { timeout }), PASSING.tla),
  },
  dafny_scaffold: {
    description: 'Derive dafny/model.dfy and dafny/contract.dfy from tla/model.tla (always rewritten) and write dafny/spec.dfy with the operations to implement (kept if it exists). Needs a fresh passing TLA+ check and a model within the supported TLA+ subset.',
    input: object({ name: NAME, force: FORCE_GATE }, ['name']),
    annotations: ADDITIVE,
    run: (root, { name, force }) => dafny.scaffold(root, name, { force }),
  },
  dafny_verify: {
    description: `Re-derive the contract from tla/model.tla, prove that dafny/spec.dfy meets it, compare the contract with TLC, and record the verdict. Needs a fresh passing TLA+ check. May take minutes. ${VERDICT_NOTE} Details are in the file at \`report\`.`,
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
    description: 'Check that every artefact exists and is filled in, both checks are passing and fresh, every question is answered and its answer cited in requirements.md, mapping.md resolves and covers every contract operation, and neither the spec nor the mapped code has changed since the spec was last closed; write validation-report.md. Closes the spec only when `blockers` is empty.',
    input: object(
      {
        name: NAME,
        advance: { type: 'boolean', description: 'Set false to report without changing the phase. Default: true.' },
        accept_code: {
          type: 'boolean',
          description: 'Confirm that spec and mapped code reported as changed still belong together. Only after re-reading each changed file against the mapping.md rows it affects.',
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
