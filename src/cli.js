// rd-flow CLI.
//
// Thin command dispatcher. Each command is a one-liner that calls into the
// service layer. Keep it that way — anything else belongs in src/services/.

import path from 'node:path';
import { install } from './installer/install.js';
import * as workflow from './services/workflow.js';
import * as tla from './services/tla.js';
import * as dafny from './services/dafny.js';
import * as impl from './services/implementation.js';
import * as validate from './services/validate.js';
import * as questions from './services/questions.js';
import * as tools from './services/tools.js';
import { renderQuestion } from './services/status.js';
import { PASSING } from './services/integrity.js';
import { info, warn, error } from './utils/log.js';

const HELP = `rd-flow — refinement-driven workflow scaffold

Usage:
  rd-flow init [--force] [--agent <name>]
  rd-flow spec new <name> [--title "..."] [--summary "..."]
  rd-flow spec list
  rd-flow status [<name>]
  rd-flow question add <name> --ask "..." --example "..."
                       --option "..." --option "..." [--recommend <n>]
  rd-flow question list <name> [--json]
  rd-flow question answer <name> <id> --text "..." --by <who>
  rd-flow question withdraw <name> <id> --reason "..."
  rd-flow tla scaffold <name>
  rd-flow tla check <name> [--timeout <sec>]
  rd-flow dafny scaffold <name> [--force]
  rd-flow dafny verify <name> [--timeout <sec>]
  rd-flow dafny build <name> --target cs|java|go|js|py|cpp|rs
                      [--timeout <sec>] [--force]
  rd-flow impl scaffold <name> [--force]
  rd-flow validate <name> [--accept-code | --no-advance] [--json]
  rd-flow advance <name> <phase> [--force]   (any phase but validate)
  rd-flow gate <name> [<phase>]      (exit 1 if the gate is closed; default phase: implement)
  rd-flow tools install   [--tool tla|dafny|all] [--force]
                          [--tla-version <v>] [--dafny-version <v>]
                          [--dafny-platform <id>]
                          [--sha256 <hex>] [--skip-checksum]
                          (downloads are SHA-256 verified; --sha256 needs --tool tla|dafny)
  rd-flow tools uninstall [--tool tla|dafny|all]
  rd-flow tools status
  rd-flow mcp [--project <dir>]      (MCP server on stdio, for agents)
  rd-flow help

An option's value may also be written --option=value, which it must be when the
value starts with --. Options and arguments a command does not know are errors.

Phases: discovery | requirements | tla-model | tla-check |
        dafny-refine | dafny-prove | dafny-build | implement | validate

Gates: entering dafny-refine needs a fresh passing TLA+ check; entering
dafny-build / implement / validate also needs a fresh Dafny verification.
All of these also need every question of the spec to be settled.
--force overrides a gate that a check keeps closed and records it in
manifest.overrides. It does not pass an open question.
The scaffolds only create what is missing. In a later phase they leave the
phase alone; \`advance\` goes back.
A result is stale once its inputs, rd-flow or the tools change; a TLA+ result
also once a question is answered.

Where a requirement can be read in more than one way, \`question add\`
records it with an example, and the person who owns the requirement decides.
rd-flow cannot notice a question that nobody asked.

Check verdicts: passed|verified|built, failed, error, timeout, skipped.
Only the first group counts as success: with any other verdict \`tla check\`,
\`dafny verify\` and \`dafny build\` exit 1, as does \`validate\` when blocked.
\`tla check\` also fails when an action of the model never happens.

\`dafny scaffold\` and \`dafny verify\` derive dafny/model.dfy and
dafny/contract.dfy from tla/model.tla; what you write is dafny/spec.dfy.

validate is the only command that closes a spec. It remembers the spec and
its mapped code, and blocks once either changes; --accept-code confirms you
re-checked that they still belong together. A failed or outdated \`dafny build\`
blocks only if mapping.md cites code under dafny/out/.
`;

// What each command takes: `args` by position (`?` = may be left out), `on`
// switches, `value` options with a value, `list` options that may repeat.
// Anything else is refused, so that a typo is not silently ignored.
const COMMANDS = {
  init: { on: ['force'], value: ['agent'] },
  'spec new': { args: ['name'], value: ['title', 'summary'] },
  'spec list': {},
  status: { args: ['name?'] },
  'question add': { args: ['name'], value: ['ask', 'example', 'recommend'], list: ['option'] },
  'question list': { args: ['name'], on: ['json'] },
  'question answer': { args: ['name', 'id'], value: ['text', 'by'] },
  'question withdraw': { args: ['name', 'id'], value: ['reason'] },
  'tla scaffold': { args: ['name'] },
  'tla check': { args: ['name'], value: ['timeout'] },
  'dafny scaffold': { args: ['name'], on: ['force'] },
  'dafny verify': { args: ['name'], value: ['timeout'] },
  'dafny build': { args: ['name'], on: ['force'], value: ['target', 'timeout'] },
  'impl scaffold': { args: ['name'], on: ['force'] },
  // --strict used to be needed for exit code 1; it is still accepted.
  validate: { args: ['name'], on: ['accept-code', 'no-advance', 'json', 'strict'] },
  'tools install': { on: ['force', 'skip-checksum'], value: ['tool', 'tla-version', 'dafny-version', 'dafny-platform', 'sha256'] },
  'tools uninstall': { value: ['tool'] },
  'tools status': {},
  advance: { args: ['name', 'phase'], on: ['force'] },
  gate: { args: ['name', 'phase?'] },
  mcp: { value: ['project'] },
};

export async function run(argv) {
  const cwd = process.cwd();
  if (!argv.length || ['help', '--help', '-h'].includes(argv[0])) {
    process.stdout.write(HELP);
    return;
  }
  const { command, args: { name, id, phase }, opts } = parse(argv);
  if (opts.help) {
    process.stdout.write(HELP);
    return;
  }

  switch (command) {
    case 'init':
      install(cwd, { force: !!opts.force, agent: opts.agent });
      return;
    case 'spec new': {
      const result = workflow.createSpec(cwd, name, { title: opts.title, summary: opts.summary });
      info(`spec '${result.name}' created at ${path.relative(cwd, result.root)}`);
      return;
    }
    case 'spec list': {
      const names = workflow.specs(cwd);
      if (!names.length) info('(no specs yet)');
      else names.forEach((n) => process.stdout.write(`${n}\n`));
      return;
    }
    case 'status': {
      const result = workflow.status(cwd, name);
      json(result);
      const broken = (result.specs ?? []).filter((s) => s.error);
      for (const s of broken) error(`${s.name}: ${s.error}`);
      exitUnless(!broken.length);
      return;
    }
    case 'question list': {
      const r = questions.list(cwd, name);
      if (opts.json) json(r);
      else if (!r.questions.length) info('(no questions)');
      else process.stdout.write(r.questions.flatMap(renderQuestion).join('\n') + '\n');
      return;
    }
    case 'question add': {
      const recommended = opts.recommend === undefined ? undefined : Number(opts.recommend);
      const q = questions.add(cwd, name, { question: opts.ask, example: opts.example, options: opts.option, recommended });
      info(`${q.id} recorded; gates from dafny-refine on stay closed until it is settled`);
      return;
    }
    case 'question answer':
    case 'question withdraw': {
      const q = command === 'question answer'
        ? questions.answer(cwd, name, id, { answer: opts.text, by: opts.by })
        : questions.withdraw(cwd, name, id, { reason: opts.reason });
      info(`${q.id} ${q.status}`);
      return;
    }
    case 'tla scaffold':
      tla.scaffold(cwd, name);
      info(`TLA+ scaffold materialised for '${name}'`);
      return;
    case 'tla check': {
      const r = tla.runCheck(cwd, name, { timeout: opts.timeout });
      info(`TLA+ check status: ${r.status} — ${r.summary}`);
      info(`report: ${path.relative(cwd, r.report)}`);
      exitUnless(r.status === PASSING.tla);
      return;
    }
    case 'dafny scaffold': {
      const r = dafny.scaffold(cwd, name, { force: !!opts.force });
      reportOverride(r.gate);
      info(`Dafny scaffold materialised for '${name}'`);
      return;
    }
    case 'dafny verify': {
      const r = dafny.runVerify(cwd, name, { timeout: opts.timeout });
      info(`Dafny verify status: ${r.status} — ${r.summary}`);
      info(`report: ${path.relative(cwd, r.report)}`);
      exitUnless(r.status === PASSING.dafny);
      return;
    }
    case 'dafny build': {
      const r = dafny.runBuild(cwd, name, { target: opts.target, timeout: opts.timeout, force: !!opts.force });
      reportOverride(r.gate);
      info(`Dafny build status: ${r.status} — ${r.summary}`);
      info(`report: ${path.relative(cwd, r.report)}`);
      if (r.outDir) info(`output: ${path.relative(cwd, r.outDir)}`);
      exitUnless(r.status === PASSING.dafny_build);
      return;
    }
    case 'impl scaffold': {
      const r = impl.scaffold(cwd, name, { force: !!opts.force });
      reportOverride(r.gate);
      info(`implementation scaffold materialised for '${name}'`);
      return;
    }
    case 'validate': {
      const r = validate.runValidate(cwd, name, {
        advance: !opts['no-advance'],
        acceptCode: !!opts['accept-code'],
      });
      if (opts.json) json(r);
      else {
        info(`validation status: ${r.status} — see ${path.relative(cwd, r.report)}`);
        for (const b of r.blockers) error(b);
      }
      exitUnless(r.status === 'passed');
      return;
    }
    case 'tools install': {
      const { tool = 'all', sha256 } = opts;
      if (sha256 && tool === 'all') throw new Error('tools install: --sha256 applies to one tool; add --tool tla|dafny');
      json(await tools.install(cwd, {
        tool,
        tlaSha256: tool === 'tla' ? sha256 : undefined,
        dafnySha256: tool === 'dafny' ? sha256 : undefined,
        skipChecksum: !!opts['skip-checksum'],
        force: !!opts.force,
        tlaVersion: opts['tla-version'],
        dafnyVersion: opts['dafny-version'],
        dafnyPlatform: opts['dafny-platform'],
      }));
      return;
    }
    case 'tools uninstall': {
      const result = tools.uninstall(cwd, { tool: opts.tool });
      json(result);
      exitUnless(!Object.values(result).some((r) => r.status === 'incomplete'));
      return;
    }
    case 'tools status':
      json(tools.status(cwd));
      return;
    case 'advance': {
      const r = workflow.advance(cwd, name, phase, { force: !!opts.force });
      reportOverride(r.gate);
      info(`spec '${name}' advanced to '${phase}'`);
      return;
    }
    case 'gate': {
      const r = workflow.gate(cwd, name, phase);
      json(r);
      exitUnless(r.ok);
      return;
    }
    case 'mcp': {
      // Loaded on demand so other commands don't pay for the MCP SDK.
      const { serve } = await import('./mcp/server.js');
      serve({ project: opts.project });
    }
  }
}

const json = (value) => process.stdout.write(JSON.stringify(value, null, 2) + '\n');

// The command itself ran (its report and manifest entry are written), but
// scripts and CI must not read an unsuccessful verdict as success.
function exitUnless(ok) {
  if (!ok) process.exitCode = 1;
}

function reportOverride(gate) {
  if (gate?.overridden) {
    warn(`gate for '${gate.phase}' overridden with --force (recorded in manifest.overrides):`);
    for (const u of gate.unmet) warn(`  - ${u}`);
  }
}

// → { command, args: { name, … }, opts: { … } }, or an error that says what is
// wrong with the command line.
function parse(argv) {
  const [first, second] = argv;
  const command = Object.hasOwn(COMMANDS, first) ? first : `${first} ${second}`;
  if (!Object.hasOwn(COMMANDS, command)) {
    const group = Object.keys(COMMANDS).filter((c) => c.startsWith(`${first} `));
    if (group.length && (second === '--help' || second === '-h')) return { command, args: {}, opts: { help: true } };
    throw new Error(group.length
      ? `${second === undefined ? `${first}: missing subcommand` : `unknown subcommand: ${command}`} (one of: ${group.map((c) => c.slice(first.length + 1)).join(' | ')})`
      : `unknown command: ${first} (run \`rd-flow help\`)`);
  }
  const { args: names = [], on = [], value = [], list = [] } = COMMANDS[command];
  const rest = argv.slice(command === first ? 1 : 2);
  const fail = (message) => { throw new Error(`${command}: ${message}`); };
  const opts = {};
  const given = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--help' || a === '-h') return { command, args: {}, opts: { help: true } };
    if (!a.startsWith('-')) {
      const before = rest[i - 1]?.slice(2);
      if (given.length === names.length) fail(on.includes(before) ? `--${before} takes no value (got '${a}'); leave the option out to turn it off` : `unexpected argument '${a}'`);
      given.push(a);
      continue;
    }
    const [, key, inline] = /^--([^=]+)(?:=([\s\S]*))?$/.exec(a) ?? [];
    if (on.includes(key)) {
      if (inline !== undefined) fail(`--${key} takes no value; leave the option out to turn it off`);
      opts[key] = true;
      continue;
    }
    if (!value.includes(key) && !list.includes(key)) {
      const known = [...on, ...value, ...list].map((o) => `--${o}`).join(', ');
      fail(`unknown option: ${a.split('=')[0]} (${known ? `it takes ${known}` : 'it takes none'})`);
    }
    const next = rest[i + 1];
    if (inline === undefined && (next === undefined || next.startsWith('--'))) {
      fail(`--${key} needs a value${next ? ` (if it is '${next}', write --${key}=${next})` : ''}`);
    }
    const v = inline ?? next;
    if (inline === undefined) i++;
    if (!v.trim()) fail(`--${key} needs a value`);
    if (list.includes(key)) (opts[key] ??= []).push(v);
    else if (key in opts) fail(`--${key} is given twice`);
    else opts[key] = v;
  }
  const missing = names.slice(given.length).find((n) => !n.endsWith('?'));
  if (missing) fail(`missing <${missing}>`);
  return { command, args: Object.fromEntries(given.map((v, i) => [names[i].replace('?', ''), v])), opts };
}
