// Dafny scaffolding + verify + build runner.
// Mirror of services/tla.js so the phases stay structurally aligned.
//
// `dafny verify` runs on contract.dfy, which is generated from the TLA+ model
// (contract.js) and calls the author's spec.dfy: what has to be proved does
// not depend on what spec.dfy says about itself.
//
// Verify verdicts:
//   verified — exit 0 and "Dafny program verifier finished with N verified, 0 errors", N > 0,
//              and the generated contract agrees with TLC
//   failed   — verification errors (exit 4), nothing to verify (N = 0), a
//              construct that bypasses proof, or a contract that differs from TLC
//   error    — CLI / parse / resolution / compile errors, unexpected output,
//              or a model no contract can be derived from
//   timeout  — exceeded the configured timeout
//   skipped  — dafny not installed (phase incomplete)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { specPaths } from './paths.js';
import { writeRendered } from './templates.js';
import { ensureDir, exists, writeFileSafe } from '../utils/fs.js';
import { readManifest, updateManifest } from './status.js';
import { resolveTool } from './tools.js';
import { redactPaths, runProcess } from './runner.js';
import { timeoutMs } from './config.js';
import { autoAdvance, enforceGate, freshness, inputsHash, moveForward, origin, recordOverride } from './integrity.js';
import { authorProblems, compareContract, deriveContract, implementationModule, writeContract } from './contract.js';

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
  // Before anything is written: a model without a contract has no skeleton.
  const derived = deriveContract(projectRoot, p, { timeoutMs: timeoutMs(projectRoot, 'dafny_verify') });
  if (derived.status) throw new Error(`dafny scaffold: ${derived.summary}`);
  ensureDir(p.dafny.dir);
  const vars = { spec_name: name };
  writeContract(p, name, derived.translation);
  const spec = writeFileSafe(p.dafny.spec, derived.translation.skeleton(implementationModule(name)));
  writeRendered(projectRoot, p.dafny.refinement, 'dafny/refinement.md', vars);
  writeRendered(projectRoot, p.dafny.report, 'dafny/proof-report.md', { ...vars, last_run: '(never)', status: 'pending', output: '(not yet executed)' });

  updateManifest(projectRoot, name, (m) => {
    recordOverride(m, gate);
    if (spec.written) m.artifacts.dafny_spec = 'draft';
    moveForward(m, 'dafny-refine', `Fill in the method bodies in dafny/spec.dfy, then run \`rd-flow dafny verify ${name}\`.`);
  });
  return { ...p.dafny, gate };
}

export function runVerify(projectRoot, name, { timeout } = {}) {
  const p = specPaths(projectRoot, name);
  if (!exists(p.dafny.spec)) {
    throw new Error(`Dafny spec not scaffolded — run \`rd-flow dafny scaffold ${name}\``);
  }

  const { verdict, run, from } = verifyAgainstModel(projectRoot, name, p, requireManifest(projectRoot, name), timeoutMs(projectRoot, 'dafny_verify', timeout));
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
      ...from,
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

const NOT_RUN = { kind: 'exited', exitCode: null, stdout: '', stderr: '', durationMs: 0 };

// → { verdict, run, from }; the first step that does not succeed decides.
function verifyAgainstModel(projectRoot, name, p, manifest, limit) {
  const deadline = Date.now() + limit;
  const started = Date.now();
  // spawnSync takes 0 as "no limit".
  const timeLeft = () => Math.max(1, deadline - Date.now());
  const result = (verdict, run = NOT_RUN) => ({
    verdict, run: { ...run, durationMs: Date.now() - started }, from: from ?? origin(projectRoot, name, 'dafny'),
  });
  let from = null;

  const { tla } = freshness(projectRoot, name, manifest);
  if (!tla.passing || tla.stale) {
    return result({ status: 'error', summary: `the contract comes from the TLA+ model, whose check is ${tla.stale ? `stale (${tla.why})` : `'${tla.status}'`} — run \`rd-flow tla check ${name}\` first` });
  }
  const model = inputsHash(projectRoot, name, 'tla');
  const derived = deriveContract(projectRoot, p, { timeoutMs: timeLeft() });
  if (derived.status) return result(derived);
  writeContract(p, name, derived.translation);

  // Hash *before* checking so an edit during a long run can't be credited.
  from = origin(projectRoot, name, 'dafny');
  if (inputsHash(projectRoot, name, 'tla') !== model) return result({ status: 'error', summary: 'the TLA+ model changed while the contract was derived from it — run again' });
  const problems = authorProblems(p);
  if (problems.length) {
    return result({ status: 'failed', summary: `${problems[0]}${problems.length > 1 ? ` (and ${problems.length - 1} more)` : ''}`, details: problems });
  }

  const run = runProcess(resolveTool(projectRoot, 'dafny'), ['verify', '--verify-included-files', p.dafny.contract], { timeoutMs: timeLeft() });
  const proof = interpretDafnyVerify(run);
  if (proof.status !== 'verified') return result(proof, run);

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-tlc-'));
  try {
    const agreement = compareContract(projectRoot, p, derived, {
      distinctStates: manifest.checks.tla.distinct_states,
      timeLeft,
      metadir: () => fs.mkdtempSync(path.join(scratch, 'm-')),
    });
    if (agreement.status !== 'verified') return result(agreement, run);
    return result({ ...proof, summary: `${proof.summary}; ${agreement.summary}` }, run);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

// Dafny's JavaScript back end only builds where bignumber.js can be loaded.
// rd-flow has it; the project does not need it until it runs the code.
function buildEnv(target) {
  if (target !== 'js') return {};
  const file = createRequire(import.meta.url).resolve('bignumber.js');
  const modules = file.slice(0, file.lastIndexOf(`${path.sep}bignumber.js${path.sep}`));
  return { NODE_PATH: [process.env.NODE_PATH, modules].filter(Boolean).join(path.delimiter) };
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

  const from = origin(projectRoot, name, 'dafny_build');
  const dafny = resolveTool(projectRoot, 'dafny');
  // `--output` controls where dafny places the emitted artefacts. We point
  // it at our per-target subdir so re-running for a different target does
  // not clobber prior output.
  const args = ['build', `--target:${target}`, `--output:${path.join(outDir, 'spec')}`, p.dafny.spec];
  const run = runProcess(dafny, args, { timeoutMs: timeoutMs(projectRoot, 'dafny_build', timeout), env: buildEnv(target) });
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
      ...from,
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
      return { status: 'failed', summary: '0 verified: there is nothing to prove, so this run proves nothing', counts };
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
    ...(verdict.details?.length ? ['', '## Findings', ...verdict.details.map((d) => `- ${d}`)] : []),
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
