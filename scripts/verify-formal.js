// Re-verify every spec under .formal/specs with the real tools.
//
// The committed manifests *claim* that checks passed; this script proves the
// claims still hold from a clean checkout:
//
//   - a passing result is recorded → its inputs, rd-flow and the tools must be
//                                    unchanged since that run (changing one
//                                    without re-checking is a failure)
//   - spec closed (phase validate) → `validate` must still pass, judged on the
//                                    committed results, before any re-run
//                                    refreshes them. A spec that was closed
//                                    and reopened is reported as such
//   - tla/model.tla present        → `tla check` must be `passed`
//   - dafny/spec.dfy present       → `dafny verify` must be `verified`, and
//                                    the committed model.dfy / contract.dfy
//                                    must be what tla/ translates to
//   - a dafny build was recorded   → rebuilding must give `built` *and*
//                                    byte-identical output to what is committed
//                                    (Dafny's emitter is deterministic)
//
// It works on a temporary copy of the project, so the working tree (reports,
// manifests, timestamps) is never modified — safe to run locally:
//
//   node bin/rd-flow.js tools install   # once
//   npm run verify:formal
//
// `node scripts/verify-formal.js <dir>` verifies another project instead.
//
// Exit code 1 if any spec fails. A failing tool's report is printed, and the
// remaining specs are still verified.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listSpecs } from '../src/services/spec.js';
import { specPaths } from '../src/services/paths.js';
import { readManifest } from '../src/services/status.js';
import * as tla from '../src/services/tla.js';
import * as dafny from '../src/services/dafny.js';
import { runValidate } from '../src/services/validate.js';
import { freshness } from '../src/services/integrity.js';

const REPO = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', 'node_modules']);
const MAX_REPORT_LINES = 200;

function copyProject() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-verify-'));
  fs.cpSync(REPO, tmp, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(REPO, src);
      return !SKIP.has(rel.split(path.sep)[0]) && rel !== path.join('.formal', 'tools');
    },
  });
  // Reuse the installed toolchain instead of copying hundreds of MB.
  const tools = path.join(REPO, '.formal', 'tools');
  if (fs.existsSync(tools)) fs.symlinkSync(tools, path.join(tmp, '.formal', 'tools'), 'dir');
  return tmp;
}

function filesUnder(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true })
    .filter((f) => fs.statSync(path.join(dir, f)).isFile())
    .sort();
}

function sameTree(a, b) {
  const fa = filesUnder(a);
  const fb = filesUnder(b);
  if (fa.join('\n') !== fb.join('\n')) return `file lists differ: [${fa}] vs [${fb}]`;
  for (const f of fa) {
    if (!fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f)))) return `${f} differs`;
  }
  return null;
}

const sameFile = (a, b) => [a, b].every((f) => fs.existsSync(f)) && fs.readFileSync(a).equals(fs.readFileSync(b));

// The temp copy (and the reports in it) is deleted on exit, so a failing
// tool's output has to be shown here or it is lost.
function readReport(file) {
  if (!file || !fs.existsSync(file)) return null;
  const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n');
  const hidden = lines.length - MAX_REPORT_LINES;
  return hidden > 0 ? [...lines.slice(0, MAX_REPORT_LINES), `… ${hidden} more line(s)`] : lines;
}

function verifySpec(root, name) {
  const p = specPaths(root, name);
  const steps = [];
  const step = (label, ok, detail, report = null) => {
    steps.push({ label, ok, detail, report: ok ? null : readReport(report) });
    return ok;
  };
  // A step that throws is a failed step; it must not hide the other results.
  const attempt = (label, fn) => {
    try {
      return fn();
    } catch (e) {
      return step(label, false, e.message);
    }
  };

  let committed;
  if (attempt('manifest', () => { committed = readManifest(REPO, name); }) === false) return steps;

  // Committed results first: the re-runs below record fresh ones in the copy.
  for (const [check, f] of Object.entries(freshness(REPO, name, committed))) {
    // A stale build is caught by the rebuild below.
    if (check === 'dafny_build' || !f.passing) continue;
    step(`recorded ${check} result is current`, !f.stale,
      f.stale ? `recorded as '${f.status}', but it is stale (${f.why}) — re-run the check and commit the result` : f.status);
  }
  if (committed?.current_phase === 'validate') {
    attempt('validate', () => {
      const r = runValidate(root, name, { advance: false });
      step('validate', r.status === 'passed', `${r.status}: ${r.summary}${r.blockers.length ? ` — ${r.blockers.join('; ')}` : ''}`);
    });
  } else if (committed?.checks.validation.code_hashes) {
    step('validate', true, `not claimed: the spec was closed before and is now back in '${committed.current_phase}'`);
  }

  let checksOk = true;
  if (fs.existsSync(p.tla.model)) {
    checksOk = attempt('tla check', () => {
      const r = tla.runCheck(root, name);
      return step('tla check', r.status === 'passed', `${r.status}: ${r.summary}`, r.report);
    }) && checksOk;
  }
  if (fs.existsSync(p.dafny.spec)) {
    checksOk = attempt('dafny verify', () => {
      const r = dafny.runVerify(root, name);
      const verified = step('dafny verify', r.status === 'verified', `${r.status}: ${r.summary}`, r.report);
      const differs = ['model', 'contract'].filter((f) => !sameFile(p.dafny[f], specPaths(REPO, name).dafny[f]));
      return step('committed contract matches the model', !differs.length,
        differs.length ? `dafny/${differs.join('.dfy and dafny/')}.dfy differ from what tla/ translates to` : 'identical') && verified;
    }) && checksOk;
  }
  const build = committed?.checks?.dafny_build;
  if (build?.status === 'built' && build.target) {
    const label = `dafny build (${build.target})`;
    if (!checksOk) {
      step(label, false, 'not run: a check it depends on failed');
    } else {
      attempt(label, () => {
        const r = dafny.runBuild(root, name, { target: build.target });
        if (!step(label, r.status === 'built', `${r.status}: ${r.summary}`, r.report)) return;
        const diff = sameTree(p.dafny.outForTarget(build.target), specPaths(REPO, name).dafny.outForTarget(build.target));
        step('compiled output matches commit', diff === null,
          diff ?? 'identical — committed code is what the verified spec compiles to');
      });
    }
  }
  return steps;
}

const quietLog = console.log;
const root = copyProject();
let failed = 0;
try {
  const specs = listSpecs(REPO);
  if (!specs.length) quietLog('no specs under .formal/specs');
  for (const name of specs) {
    quietLog(`# ${name}`);
    console.log = () => {}; // services' installer/log noise
    let steps;
    try {
      steps = verifySpec(root, name);
    } finally {
      console.log = quietLog;
    }
    if (!steps.length) quietLog('  (nothing to verify yet)');
    for (const s of steps) {
      quietLog(`  ${s.ok ? 'ok  ' : 'FAIL'} ${s.label} — ${s.detail}`);
      for (const line of s.report ?? []) quietLog(`       | ${line}`);
      if (!s.ok) failed++;
    }
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

quietLog('');
if (failed) {
  quietLog(`VERIFY-FORMAL FAILED — ${failed} step(s)`);
  process.exitCode = 1;
} else {
  quietLog('VERIFY-FORMAL OK');
}
