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

Phases: discovery | requirements | tla-model | tla-check |
        dafny-refine | dafny-prove | dafny-build | implement | validate

Gates: entering dafny-refine needs a fresh passing TLA+ check; entering
dafny-build / implement / validate also needs a fresh Dafny verification.
All of these also need every question of the spec to be settled.
--force overrides a gate that a check keeps closed and records it in
manifest.overrides. It does not pass an open question.
A result is stale once its inputs, rd-flow or the tools change; a TLA+ result
also once a question is answered.

Where a requirement can be read in more than one way, \`question add\`
records it with an example, and the person who owns the requirement decides.
rd-flow cannot notice a question that nobody asked.

Check verdicts: passed|verified|built, failed, error, timeout, skipped.
Only the first group counts as success: with any other verdict \`tla check\`,
\`dafny verify\` and \`dafny build\` exit 1, as does \`validate\` when blocked.

\`dafny scaffold\` and \`dafny verify\` derive dafny/model.dfy and
dafny/contract.dfy from tla/model.tla; what you write is dafny/spec.dfy.

validate is the only command that closes a spec. It remembers the spec and
its mapped code, and blocks once either changes; --accept-code confirms you
re-checked that they still belong together.
`;

export async function run(argv) {
  const cwd = process.cwd();
  const [cmd, sub, ...rest] = argv;

  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    process.stdout.write(HELP);
    return;
  }

  switch (cmd) {
    case 'init': {
      const opts = parseFlags(argv.slice(1));
      install(cwd, { force: !!opts.force, agent: opts.agent });
      return;
    }
    case 'spec': {
      if (sub === 'new') {
        const [name, ...flagArgs] = rest;
        if (!name) throw new Error('spec new: missing <name>');
        const opts = parseFlags(flagArgs);
        const result = workflow.createSpec(cwd, name, { title: opts.title, summary: opts.summary });
        info(`spec '${result.name}' created at ${path.relative(cwd, result.root)}`);
        return;
      }
      if (sub === 'list') {
        const names = workflow.specs(cwd);
        if (!names.length) info('(no specs yet)');
        else names.forEach((n) => process.stdout.write(`${n}\n`));
        return;
      }
      throw new Error(`unknown subcommand: spec ${sub}`);
    }
    case 'status': {
      const result = workflow.status(cwd, sub);
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
      return;
    }
    case 'question': {
      const [name, ...flagArgs] = rest;
      ensureName(name, `question ${sub}`);
      if (sub === 'list') {
        const r = questions.list(cwd, name);
        if (parseFlags(flagArgs).json) process.stdout.write(JSON.stringify(r, null, 2) + '\n');
        else if (!r.questions.length) info('(no questions)');
        else process.stdout.write(r.questions.flatMap(renderQuestion).join('\n') + '\n');
        return;
      }
      if (sub === 'add') {
        const opts = parseFlags(flagArgs);
        const recommended = opts.recommend === undefined ? undefined : Number(opts.recommend);
        const q = questions.add(cwd, name, { question: opts.ask, example: opts.example, options: opts.option, recommended });
        info(`${q.id} recorded; gates from dafny-refine on stay closed until it is settled`);
        return;
      }
      const [id, ...settleArgs] = flagArgs;
      if (sub !== 'answer' && sub !== 'withdraw') throw new Error(`unknown subcommand: question ${sub}`);
      if (!id || id.startsWith('--')) throw new Error(`question ${sub}: missing <id>, e.g. Q1`);
      const opts = parseFlags(settleArgs);
      const q = sub === 'answer'
        ? questions.answer(cwd, name, id, { answer: opts.text, by: opts.by })
        : questions.withdraw(cwd, name, id, { reason: opts.reason });
      info(`${q.id} ${q.status}`);
      return;
    }
    case 'tla': {
      if (sub === 'scaffold') {
        ensureName(rest[0], 'tla scaffold');
        tla.scaffold(cwd, rest[0]);
        info(`TLA+ scaffold materialised for '${rest[0]}'`);
        return;
      }
      if (sub === 'check') {
        const [name, ...flagArgs] = rest;
        ensureName(name, 'tla check');
        const opts = parseFlags(flagArgs);
        const r = tla.runCheck(cwd, name, { timeout: flagValue(opts.timeout) });
        info(`TLA+ check status: ${r.status} — ${r.summary}`);
        info(`report: ${path.relative(cwd, r.report)}`);
        exitUnless(r.status === PASSING.tla);
        return;
      }
      throw new Error(`unknown subcommand: tla ${sub}`);
    }
    case 'dafny': {
      if (sub === 'scaffold') {
        const [name, ...flagArgs] = rest;
        ensureName(name, 'dafny scaffold');
        const opts = parseFlags(flagArgs);
        const r = dafny.scaffold(cwd, name, { force: !!opts.force });
        reportOverride(r.gate);
        info(`Dafny scaffold materialised for '${name}'`);
        return;
      }
      if (sub === 'verify') {
        const [name, ...flagArgs] = rest;
        ensureName(name, 'dafny verify');
        const opts = parseFlags(flagArgs);
        const r = dafny.runVerify(cwd, name, { timeout: flagValue(opts.timeout) });
        info(`Dafny verify status: ${r.status} — ${r.summary}`);
        info(`report: ${path.relative(cwd, r.report)}`);
        exitUnless(r.status === PASSING.dafny);
        return;
      }
      if (sub === 'build') {
        const [name, ...flagArgs] = rest;
        ensureName(name, 'dafny build');
        const opts = parseFlags(flagArgs);
        const target = typeof opts.target === 'string' ? opts.target : undefined;
        const r = dafny.runBuild(cwd, name, { target, timeout: flagValue(opts.timeout), force: !!opts.force });
        reportOverride(r.gate);
        info(`Dafny build status: ${r.status} — ${r.summary}`);
        info(`report: ${path.relative(cwd, r.report)}`);
        if (r.outDir) info(`output: ${path.relative(cwd, r.outDir)}`);
        exitUnless(r.status === PASSING.dafny_build);
        return;
      }
      throw new Error(`unknown subcommand: dafny ${sub}`);
    }
    case 'impl': {
      if (sub === 'scaffold') {
        const [name, ...flagArgs] = rest;
        ensureName(name, 'impl scaffold');
        const opts = parseFlags(flagArgs);
        const r = impl.scaffold(cwd, name, { force: !!opts.force });
        reportOverride(r.gate);
        info(`implementation scaffold materialised for '${name}'`);
        return;
      }
      throw new Error(`unknown subcommand: impl ${sub}`);
    }
    case 'validate': {
      ensureName(sub, 'validate');
      const opts = parseFlags(rest);
      const r = validate.runValidate(cwd, sub, {
        advance: !opts['no-advance'],
        acceptCode: !!opts['accept-code'],
      });
      if (opts.json) {
        process.stdout.write(JSON.stringify(r, null, 2) + '\n');
      } else {
        info(`validation status: ${r.status} — see ${path.relative(cwd, r.report)}`);
        for (const b of r.blockers) error(b);
      }
      // --strict used to be needed for this; it is still accepted.
      exitUnless(r.status === 'passed');
      return;
    }
    case 'tools': {
      if (sub === 'install') {
        const opts = parseFlags(rest);
        const tool = typeof opts.tool === 'string' ? opts.tool : 'all';
        const sha256 = flagValue(opts.sha256);
        if (sha256 && tool === 'all') throw new Error('tools install: --sha256 applies to one tool; add --tool tla|dafny');
        const result = await tools.install(cwd, {
          tool,
          tlaSha256: tool === 'tla' ? sha256 : undefined,
          dafnySha256: tool === 'dafny' ? sha256 : undefined,
          skipChecksum: !!opts['skip-checksum'],
          force: !!opts.force,
          tlaVersion: typeof opts['tla-version'] === 'string' ? opts['tla-version'] : undefined,
          dafnyVersion: typeof opts['dafny-version'] === 'string' ? opts['dafny-version'] : undefined,
          dafnyPlatform: typeof opts['dafny-platform'] === 'string' ? opts['dafny-platform'] : undefined,
        });
        process.stdout.write(JSON.stringify(result, null, 2) + '\n');
        return;
      }
      if (sub === 'uninstall') {
        const opts = parseFlags(rest);
        const result = tools.uninstall(cwd, {
          tool: typeof opts.tool === 'string' ? opts.tool : 'all',
        });
        process.stdout.write(JSON.stringify(result, null, 2) + '\n');
        return;
      }
      if (sub === 'status') {
        process.stdout.write(JSON.stringify(tools.status(cwd), null, 2) + '\n');
        return;
      }
      throw new Error(`unknown subcommand: tools ${sub}`);
    }
    case 'advance': {
      const [name, phase, ...flagArgs] = [sub, ...rest];
      if (!name || !phase || phase.startsWith('--')) throw new Error('advance: usage `rd-flow advance <name> <phase> [--force]`');
      const opts = parseFlags(flagArgs);
      const r = workflow.advance(cwd, name, phase, { force: !!opts.force });
      reportOverride(r.gate);
      info(`spec '${name}' advanced to '${phase}'`);
      return;
    }
    case 'gate': {
      const [name, phase] = [sub, rest[0]];
      ensureName(name, 'gate');
      const r = workflow.gate(cwd, name, phase && !phase.startsWith('--') ? phase : undefined);
      process.stdout.write(JSON.stringify(r, null, 2) + '\n');
      if (!r.ok) process.exitCode = 1;
      return;
    }
    case 'mcp': {
      const opts = parseFlags(argv.slice(1));
      if (opts.project === true) throw new Error('mcp: --project needs a directory');
      // Loaded on demand so other commands don't pay for the MCP SDK.
      const { serve } = await import('./mcp/server.js');
      serve({ project: opts.project });
      return;
    }
    default:
      throw new Error(`unknown command: ${cmd} (run \`rd-flow help\`)`);
  }
}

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

function flagValue(v) {
  return typeof v === 'string' ? v : undefined;
}

function ensureName(name, ctx) {
  if (!name) throw new Error(`${ctx}: missing <name>`);
}

// Flags that are either there or not. `--force false` must not mean "force".
const SWITCHES = new Set(['force', 'accept-code', 'no-advance', 'json', 'strict', 'skip-checksum']);
const VALUED = new Set(['agent', 'title', 'summary', 'timeout', 'target', 'tool', 'tla-version', 'dafny-version',
  'dafny-platform', 'sha256', 'project', 'ask', 'example', 'recommend', 'text', 'by', 'reason']);
const REPEATED = new Set(['option']);

function parseFlags(args) {
  const out = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = args[i + 1];
    if (SWITCHES.has(key)) {
      if (next !== undefined && !next.startsWith('--')) throw new Error(`--${key} takes no value (got '${next}'); leave the flag out to turn it off`);
      out[key] = true;
      continue;
    }
    if (REPEATED.has(key)) {
      if (next === undefined || next.startsWith('--')) throw new Error(`--${key} needs a value`);
      (out[key] ??= []).push(next);
      i++;
      continue;
    }
    if (!VALUED.has(key)) throw new Error(`unknown option: ${a}`);
    if (next === undefined || next.startsWith('--')) {
      out[key] = true;
    } else {
      out[key] = next;
      i++;
    }
  }
  return out;
}
