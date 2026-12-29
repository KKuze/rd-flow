// TLA+ scaffolding + check runner.
//
// Verdicts are derived from TLC's exit code *and* its output; a run only
// counts as `passed` when TLC exits 0 and reports a completed model check.
//
//   passed   — "Model checking completed. No error has been found.", every
//              reachable state explored, and there was something to check
//   failed   — a property was violated (TLC exit codes 10–14), or the run is
//              vacuous: no states, no INVARIANT / PROPERTY in model.cfg, or
//              an action that never happened (nothing was checked about it)
//   error    — spec/config parse error, crash, or unexpected output
//   timeout  — exceeded the configured timeout
//   skipped  — tlc not installed (the phase is *incomplete*, not passed)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { specPaths } from './paths.js';
import { writeRendered } from './templates.js';
import { parseConfig } from '../contract/config.js';
import { ensureDir, exists, readFile, writeFileSafe } from '../utils/fs.js';
import { deriveContract } from './contract.js';
import { readManifest, updateManifest } from './status.js';
import { resolveTool } from './tools.js';
import { toModuleName } from '../utils/names.js';
import { redactPaths, runProcess } from './runner.js';
import { timeoutMs } from './config.js';
import { autoAdvance, moveForward, origin } from './integrity.js';

// TLC's EC.ExitStatus violation codes.
const TLC_VIOLATION = {
  10: 'assumption violated',
  11: 'deadlock reached',
  12: 'safety property violated',
  13: 'liveness property violated',
  14: 'assertion failed',
};

export function scaffold(projectRoot, name) {
  const p = specPaths(projectRoot, name);
  if (!readManifest(projectRoot, name)) throw new Error(`spec '${name}' not found`);
  ensureDir(p.tla.dir);
  const vars = { spec_name: name, module_name: toModuleName(name) };
  const model = writeRendered(projectRoot, p.tla.model, 'tla/model.tla', vars);
  writeRendered(projectRoot, p.tla.cfg, 'tla/model.cfg', vars);
  writeRendered(projectRoot, p.tla.properties, 'tla/properties.md', vars);
  writeRendered(projectRoot, p.tla.report, 'tla/check-report.md', { ...vars, last_run: '(never)', status: 'pending', output: '(not yet executed)' });

  updateManifest(projectRoot, name, (m) => {
    if (model.written) m.artifacts.tla_model = 'draft';
    moveForward(m, 'tla-model', `Refine TLA+ model, then run \`rd-flow tla check ${name}\`.`);
  });
  return p.tla;
}

export function runCheck(projectRoot, name, { timeout } = {}) {
  const p = specPaths(projectRoot, name);
  if (!exists(p.tla.model)) {
    throw new Error(`TLA+ model not scaffolded — run \`rd-flow tla scaffold ${name}\``);
  }
  if (!exists(p.tla.cfg)) {
    throw new Error(`TLA+ config missing at ${p.tla.cfg}`);
  }

  // Hash *before* running so an edit during a long check can't be credited.
  const from = origin(projectRoot, name, 'tla', readManifest(projectRoot, name));
  const run = invokeTLC(projectRoot, p, timeoutMs(projectRoot, 'tla', timeout));
  const { invariants, properties, limits } = parseConfig(readFile(p.tla.cfg));
  const verdict = interpretTlc(run, invariants.length + properties.length);
  // Not every state was checked then, and nothing else would say so.
  if (verdict.status === 'passed' && limits.length) verdict.summary += `; only within ${limits.join(', ')}`;
  // Not part of the verdict, which is TLC's: but `dafny scaffold` would stop at
  // it, and the model is easier to change now than after more work on it.
  const derived = verdict.status === 'passed' ? deriveContract(projectRoot, p, { timeoutMs: timeoutMs(projectRoot, 'dafny_verify') }) : {};
  const obstacle = derived.status ? derived.summary : null;
  if (obstacle) verdict.summary += `. But \`dafny scaffold\` will stop: ${obstacle}`;
  const stamp = new Date().toISOString();

  writeFileSafe(
    p.tla.report,
    renderReport({ name, stamp, verdict, run: { ...run, stdout: redactPaths(run.stdout, projectRoot), stderr: redactPaths(run.stderr, projectRoot) } }),
    { overwrite: true },
  );

  updateManifest(projectRoot, name, (m) => {
    m.artifacts.tla_check = verdict.status;
    m.checks.tla = {
      status: verdict.status,
      last_run: stamp,
      summary: verdict.summary,
      exit_code: run.exitCode,
      duration_ms: run.durationMs,
      ...from,
      ...(verdict.stats && { distinct_states: verdict.stats.distinct }),
    };
    if (verdict.status === 'passed') {
      // Gate re-evaluated against the files *now*: if the model was edited
      // while TLC ran, the result is already stale and the phase must not move.
      autoAdvance(projectRoot, name, m, 'dafny-refine', `Run \`rd-flow dafny scaffold ${name}\` to begin refinement.`, 'tla');
      if (obstacle) m.next_action = `TLC found no error, but \`rd-flow dafny scaffold ${name}\` will stop: ${obstacle}`;
    } else if (verdict.status === 'skipped') {
      m.next_action = 'Install TLC (`rd-flow tools install --tool tla`) and re-run `rd-flow tla check`.';
    } else {
      m.next_action = `TLA+ check ${verdict.status}: ${verdict.summary}. See ${path.relative(projectRoot, p.tla.report)}`;
    }
  });
  return { ...verdict, report: p.tla.report };
}

// Minutes between coverage reports. TLC always gives one at the end, which is
// the only one needed.
const COVERAGE_INTERVAL = '100000';

function invokeTLC(projectRoot, p, timeout) {
  // Prefer the project-local install at .formal/tools/bin/tlc; fall back to PATH.
  const tlc = resolveTool(projectRoot, 'tlc');
  // TLC writes a `states/` directory into its metadir; keep it out of the repo.
  const metadir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-tlc-'));
  // On a violation TLC >= 1.7 also drops `model_TTrace_<ts>.{tla,bin}` next to
  // the model. `-noGenerateSpecTE` would prevent that but only exists in
  // 1.8, and 1.7.x rejects unknown flags — so remove what this run created
  // instead (the trace itself is preserved in the report's stdout).
  const before = new Set(fs.readdirSync(p.tla.dir));
  try {
    return runProcess(
      tlc,
      ['-metadir', metadir, '-coverage', COVERAGE_INTERVAL, '-config', path.basename(p.tla.cfg), path.basename(p.tla.model)],
      { timeoutMs: timeout, cwd: p.tla.dir, env: { RD_FLOW_JAVA_TMP: metadir } },
    );
  } finally {
    fs.rmSync(metadir, { recursive: true, force: true });
    for (const f of fs.readdirSync(p.tla.dir)) {
      if (!before.has(f) && /_TTrace_\d+\.(tla|bin)$/.test(f)) fs.rmSync(path.join(p.tla.dir, f), { force: true });
    }
  }
}

// Pure: map a runProcess result to { status, summary, stats }.
// `properties` is how many invariants and properties model.cfg names.
export function interpretTlc(run, properties) {
  if (run.kind === 'missing') {
    return { status: 'skipped', summary: 'tlc not found — run `rd-flow tools install --tool tla`', stats: null };
  }
  if (run.kind === 'timeout') return { status: 'timeout', summary: `tlc ${run.message}`, stats: null };
  if (run.kind === 'error') return { status: 'error', summary: `tlc ${run.message}`, stats: null };

  const out = `${run.stdout}\n${run.stderr}`;
  const stats = parseTlcStats(out);
  const statsText = stats ? ` (${stats.generated} states generated, ${stats.distinct} distinct)` : '';
  const firstError = (out.match(/^Error: (.+)$/m) || [])[1];

  if (run.exitCode === 0) {
    if (!/Model checking completed\. No error has been found\./.test(out) || !stats) {
      return { status: 'error', summary: 'tlc exited 0 but did not report a completed model check', stats };
    }
    if (stats.queued > 0) {
      return { status: 'error', summary: `tlc stopped early: ${stats.queued} state(s) were left unexplored${statsText}`, stats };
    }
    if (stats.distinct === 0) {
      return { status: 'failed', summary: 'the model has no reachable state, so this run checked nothing', stats };
    }
    if (!(properties > 0)) {
      return { status: 'failed', summary: 'model.cfg names no INVARIANT or PROPERTY, so this run checked nothing', stats };
    }
    const idle = actionsThatNeverHappened(out);
    if (!idle) return { status: 'error', summary: 'tlc did not report which actions happened', stats };
    if (idle.length) {
      return {
        status: 'failed',
        summary: `no reachable state lets ${idle.join(', ')} happen, so nothing was checked about ${idle.length === 1 ? 'it' : 'them'}: `
          + `correct the guard, enlarge the constants in model.cfg, or remove the action${statsText}`,
        stats,
      };
    }
    return { status: 'passed', summary: `no error found${statsText}`, stats };
  }
  if (TLC_VIOLATION[run.exitCode]) {
    return {
      status: 'failed',
      summary: `${TLC_VIOLATION[run.exitCode]}${firstError ? `: ${firstError}` : ''}${statsText}`,
      stats,
    };
  }
  return {
    status: 'error',
    summary: `tlc exited with status ${run.exitCode}${firstError ? `: ${firstError}` : ''}`,
    stats,
  };
}

// From TLC's final coverage report: the actions of Next that no step took, as
// text, or null when there is no such report. TLC gives each action a line
//   <Withdraw line 9, col 1 to line 9, col 16 of module model>: 0:0
// with the distinct and all states it led to; a part of Next that has no name
// of its own goes by "Next", with its position in parentheses. An action used
// in several places counts as one. What this does not show is a branch inside
// an action that is never taken.
export function actionsThatNeverHappened(out) {
  const report = out.slice(out.lastIndexOf('The coverage statistics at'));
  if (!report.startsWith('The coverage statistics at')) return null;
  const taken = new Map();
  const re = /^<(\S+) line (\d+), col \d+ to line \d+, col \d+ of module (\S+?)(?: \((\d+) (\d+) \d+ \d+\))?>: [\d,]+:([\d,]+)\s*$/gm;
  let m;
  while ((m = re.exec(report))) {
    const [, name, line, module, partLine, partColumn, count] = m;
    const where = partLine ? `the part of ${name} at ${module}.tla:${partLine}:${partColumn}` : `${name} (${module}.tla:${line})`;
    taken.set(where, (taken.get(where) ?? 0) + Number(count.replace(/,/g, '')));
  }
  return [...taken].filter(([, n]) => n === 0).map(([where]) => where);
}

function parseTlcStats(out) {
  // Last occurrence wins — TLC prints progress lines before the final tally.
  const re = /([\d,]+) states generated(?: \([^)]*\))?, ([\d,]+) distinct states found(?: \([^)]*\))?, ([\d,]+) states left on queue/g;
  let m;
  let last = null;
  while ((m = re.exec(out))) last = m;
  if (!last) return null;
  const n = (s) => Number(s.replace(/,/g, ''));
  return { generated: n(last[1]), distinct: n(last[2]), queued: n(last[3]) };
}

function renderReport({ name, stamp, verdict, run }) {
  return [
    `# TLA+ Check Report — ${name}`,
    '',
    `- Status: **${verdict.status}**`,
    `- Last run: ${stamp}`,
    `- Summary: ${verdict.summary}`,
    `- Exit code: ${run.exitCode ?? '(none)'}`,
    `- Duration: ${(run.durationMs / 1000).toFixed(1)}s`,
    '',
    '## stdout',
    '```',
    run.stdout || '(empty)',
    '```',
    '',
    '## stderr',
    '```',
    run.stderr || '(empty)',
    '```',
    '',
  ].join('\n');
}
