// Dafny scaffolding + verify + build runner.
// Mirror of services/tla.js so the phases stay structurally aligned.
//
// Verify verdicts:
//   verified — exit 0 and "Dafny program verifier finished with N verified, 0 errors", N > 0
//   failed   — verification errors (exit 4), or nothing to verify (N = 0)
//   error    — CLI / parse / resolution / compile errors, or unexpected output
//   timeout  — exceeded the configured timeout
//   skipped  — dafny not installed (phase incomplete)

import fs from 'node:fs';
import path from 'node:path';
import { specPaths } from './paths.js';
import { writeRendered } from './templates.js';
import { ensureDir, exists, writeFileSafe } from '../utils/fs.js';
import { readManifest, updateManifest } from './status.js';
import { resolveTool } from './tools.js';
import { toModuleName } from '../utils/names.js';
import { redactPaths, runProcess } from './runner.js';
import { timeoutMs } from './config.js';
import { autoAdvance, enforceGate, inputsHash, recordOverride } from './integrity.js';

// Targets accepted by `dafny build -t:<target>`. Kept explicit so the CLI
// can fail fast on typos before spawning dafny.
export const BUILD_TARGETS = ['cs', 'java', 'go', 'js', 'py', 'cpp', 'rs'];

// Dafny 4 exit codes.
const DAFNY_EXIT = {
  1: 'command-line error',
  2: 'parse/resolution/type error',
  3: 'compilation error',
  4: 'verification errors',
};

function assertTarget(target) {
  if (!target) {
    throw new Error(`dafny build: missing --target (one of: ${BUILD_TARGETS.join(' | ')})`);
  }
  if (!BUILD_TARGETS.includes(target)) {
    throw new Error(`dafny build: unknown target '${target}' (expected: ${BUILD_TARGETS.join(' | ')})`);
  }
}

function requireManifest(projectRoot, name) {
  const m = readManifest(projectRoot, name);
  if (!m) throw new Error(`spec '${name}' not found`);
  return m;
}

export function scaffold(projectRoot, name, { force = false } = {}) {
  const gate = enforceGate(projectRoot, name, 'dafny-refine', requireManifest(projectRoot, name), { force });
  const p = specPaths(projectRoot, name);
  ensureDir(p.dafny.dir);
  const vars = { spec_name: name, module_name: toModuleName(name) };
  writeRendered(p.dafny.spec, 'dafny/spec.dfy', vars);
  writeRendered(p.dafny.refinement, 'dafny/refinement.md', vars);
  writeRendered(p.dafny.report, 'dafny/proof-report.md', { ...vars, last_run: '(never)', status: 'pending', output: '(not yet executed)' });

  updateManifest(projectRoot, name, (m) => {
    recordOverride(m, gate);
    m.artifacts.dafny_spec = 'draft';
    m.current_phase = 'dafny-refine';
    m.next_action = `Refine Dafny spec, then run \`rd-flow dafny verify ${name}\`.`;
  });
  return { ...p.dafny, gate };
}

export function runVerify(projectRoot, name, { timeout } = {}) {
  const p = specPaths(projectRoot, name);
  if (!exists(p.dafny.spec)) {
    throw new Error(`Dafny spec not scaffolded — run \`rd-flow dafny scaffold ${name}\``);
  }

  const hash = inputsHash(projectRoot, name, 'dafny');
  const dafny = resolveTool(projectRoot, 'dafny');
  const run = runProcess(dafny, ['verify', p.dafny.spec], { timeoutMs: timeoutMs(projectRoot, 'dafny_verify', timeout) });
  const verdict = interpretDafnyVerify(run);
  const stamp = new Date().toISOString();

  writeFileSafe(
    p.dafny.report,
    renderProofReport({ name, stamp, verdict, run: redacted(run, projectRoot) }),
    { overwrite: true },
  );

  updateManifest(projectRoot, name, (m) => {
    m.artifacts.dafny_proof = verdict.status;
    m.checks.dafny = {
      status: verdict.status,
      last_run: stamp,
      summary: verdict.summary,
      exit_code: run.exitCode,
      duration_ms: run.durationMs,
      inputs_hash: hash,
    };
    if (verdict.status === 'verified') {
      // Build is optional but recommended; we park the spec there — but only
      // through an open gate (TLA+ must be fresh too).
      autoAdvance(projectRoot, name, m, 'dafny-build',
        `Optional: \`rd-flow dafny build ${name} --target <lang>\`. Or skip to \`rd-flow impl scaffold ${name}\`.`, 'dafny');
    } else if (verdict.status === 'skipped') {
      m.next_action = 'Install Dafny (`rd-flow tools install --tool dafny`) and re-run `rd-flow dafny verify`.';
    } else {
      m.next_action = `Dafny verify ${verdict.status}: ${verdict.summary}. See ${path.relative(projectRoot, p.dafny.report)}`;
    }
  });
  return { ...verdict, report: p.dafny.report };
}

export function runBuild(projectRoot, name, { target, timeout, force = false } = {}) {
  assertTarget(target);
  const p = specPaths(projectRoot, name);
  if (!exists(p.dafny.spec)) {
    throw new Error(`Dafny spec not scaffolded — run \`rd-flow dafny scaffold ${name}\``);
  }
  const gate = enforceGate(projectRoot, name, 'dafny-build', requireManifest(projectRoot, name), { force });

  const outDir = p.dafny.outForTarget(target);
  // Clean prior output for this target so the report reflects a fresh run.
  if (fs.existsSync(outDir)) fs.rmSync(outDir, { recursive: true, force: true });
  ensureDir(outDir);

  const hash = inputsHash(projectRoot, name, 'dafny_build');
  const dafny = resolveTool(projectRoot, 'dafny');
  // `--output` controls where dafny places the emitted artefacts. We point
  // it at our per-target subdir so re-running for a different target does
  // not clobber prior output.
  const args = ['build', `--target:${target}`, `--output:${path.join(outDir, 'spec')}`, p.dafny.spec];
  const run = runProcess(dafny, args, { timeoutMs: timeoutMs(projectRoot, 'dafny_build', timeout) });
  const files = run.kind === 'exited' && run.exitCode === 0 ? listFiles(outDir) : [];
  const verdict = interpretDafnyBuild(run, target, files.length);
  const stamp = new Date().toISOString();
  const artefacts = verdict.status === 'built' ? files.map((f) => path.relative(projectRoot, f)) : [];

  writeFileSafe(
    p.dafny.buildReport,
    renderBuildReport({ name, target, stamp, outDir: path.relative(projectRoot, outDir), artefacts, verdict, run: redacted(run, projectRoot) }),
    { overwrite: true },
  );

  updateManifest(projectRoot, name, (m) => {
    recordOverride(m, gate);
    m.artifacts.dafny_build = verdict.status;
    m.checks.dafny_build = {
      status: verdict.status,
      last_run: stamp,
      summary: verdict.summary,
      target,
      exit_code: run.exitCode,
      duration_ms: run.durationMs,
      inputs_hash: hash,
    };
    if (verdict.status === 'built') {
      // A forced build (closed gate) must not carry the spec into implement.
      autoAdvance(projectRoot, name, m, 'implement',
        `Run \`rd-flow impl scaffold ${name}\` and consume ${path.relative(projectRoot, outDir)} from the implementation.`, 'dafny_build');
    } else if (verdict.status === 'skipped') {
      m.next_action = 'Install Dafny (`rd-flow tools install --tool dafny`) and re-run `rd-flow dafny build`.';
    } else {
      m.next_action = `Dafny build (${target}) ${verdict.status}: ${verdict.summary}. See ${path.relative(projectRoot, p.dafny.buildReport)}`;
    }
  });
  return { ...verdict, report: p.dafny.buildReport, outDir, artefacts, gate };
}

// Pure: map a runProcess result for `dafny verify` to { status, summary, counts }.
export function interpretDafnyVerify(run) {
  const common = commonVerdict(run);
  if (common) return { ...common, counts: null };

  const out = `${run.stdout}\n${run.stderr}`;
  const counts = parseVerifierCounts(out);

  if (run.exitCode === 0) {
    if (!counts) {
      return { status: 'error', summary: 'dafny exited 0 but did not report verifier results', counts };
    }
    if (counts.errors > 0) {
      return { status: 'failed', summary: `${counts.errors} verification error(s) despite exit 0`, counts };
    }
    if (counts.verified === 0) {
      return { status: 'failed', summary: '0 verified: spec.dfy has nothing to prove, so this run proves nothing', counts };
    }
    return { status: 'verified', summary: `${counts.verified} verified, 0 errors`, counts };
  }
  if (run.exitCode === 4) {
    const tally = counts ? `${counts.verified} verified, ${counts.errors} error(s)` : 'verification errors';
    return { status: 'failed', summary: tally, counts };
  }
  return { status: 'error', summary: describeExit(run, out), counts };
}

// Pure: map a runProcess result for `dafny build` to { status, summary }.
export function interpretDafnyBuild(run, target, fileCount) {
  const common = commonVerdict(run);
  if (common) return common;
  const out = `${run.stdout}\n${run.stderr}`;
  if (run.exitCode === 0) {
    if (fileCount === 0) {
      return { status: 'error', summary: `dafny build --target ${target} exited 0 but produced no files` };
    }
    return { status: 'built', summary: `dafny build --target ${target} produced ${fileCount} file(s)` };
  }
  if (run.exitCode === 4) return { status: 'failed', summary: `verification errors during build (${target})` };
  return { status: 'failed', summary: describeExit(run, out) };
}

function redacted(run, projectRoot) {
  return { ...run, stdout: redactPaths(run.stdout, projectRoot), stderr: redactPaths(run.stderr, projectRoot) };
}

function commonVerdict(run) {
  if (run.kind === 'missing') {
    return { status: 'skipped', summary: 'dafny not found — run `rd-flow tools install --tool dafny`' };
  }
  if (run.kind === 'timeout') return { status: 'timeout', summary: `dafny ${run.message}` };
  if (run.kind === 'error') return { status: 'error', summary: `dafny ${run.message}` };
  return null;
}

function parseVerifierCounts(out) {
  const m = out.match(/Dafny program verifier finished with (\d+) verified, (\d+) errors?/);
  if (!m) return null;
  return { verified: Number(m[1]), errors: Number(m[2]) };
}

function describeExit(run, out) {
  const firstError = (out.match(/^.*\bError:? .+$/m) || [])[0];
  const kind = DAFNY_EXIT[run.exitCode] || `exit status ${run.exitCode}`;
  return firstError ? `${kind}: ${firstError.trim()}` : kind;
}

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir)) {
    const p = path.join(dir, entry);
    if (fs.statSync(p).isDirectory()) out.push(...listFiles(p));
    else out.push(p);
  }
  return out;
}

function renderProofReport({ name, stamp, verdict, run }) {
  return [
    `# Dafny Proof Report — ${name}`,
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

function renderBuildReport({ name, target, stamp, outDir, artefacts, verdict, run }) {
  const list = artefacts.length ? artefacts.map((f) => `- ${f}`).join('\n') : '(none)';
  return [
    `# Dafny Build Report — ${name}`,
    '',
    `- Status: **${verdict.status}**`,
    `- Target: \`${target}\``,
    `- Last run: ${stamp}`,
    `- Summary: ${verdict.summary}`,
    `- Exit code: ${run.exitCode ?? '(none)'}`,
    `- Duration: ${(run.durationMs / 1000).toFixed(1)}s`,
    `- Output dir: ${outDir}`,
    '',
    '## Artefacts',
    list,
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
