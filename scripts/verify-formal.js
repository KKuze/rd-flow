// Re-verify every spec under .formal/specs with the real tools.
//
// The committed manifests *claim* that checks passed; this script proves the
// claims still hold from a clean checkout:
//
//   - tla/model.tla present        → `tla check` must be `passed`
//   - dafny/spec.dfy present       → `dafny verify` must be `verified`
//   - a dafny build was recorded   → rebuilding must give `built` *and*
//                                    byte-identical output to what is committed
//                                    (Dafny's emitter is deterministic)
//   - spec closed (phase validate) → `validate` must still pass
//
// It works on a temporary copy of the project, so the working tree (reports,
// manifests, timestamps) is never modified — safe to run locally:
//
//   node bin/rd-flow.js tools install   # once
//   npm run verify:formal
//
// Exit code 1 if any spec fails.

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

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', 'node_modules']);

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

function verifySpec(root, name) {
  const p = specPaths(root, name);
  const committed = readManifest(REPO, name);
  const steps = [];
  const step = (label, ok, detail) => steps.push({ label, ok, detail });

  if (fs.existsSync(p.tla.model)) {
    const r = tla.runCheck(root, name);
    step('tla check', r.status === 'passed', `${r.status}: ${r.summary}`);
  }
  if (fs.existsSync(p.dafny.spec)) {
    const r = dafny.runVerify(root, name);
    step('dafny verify', r.status === 'verified', `${r.status}: ${r.summary}`);
  }
  const build = committed?.checks?.dafny_build;
  if (build?.status === 'built' && build.target) {
    const r = dafny.runBuild(root, name, { target: build.target });
    step(`dafny build (${build.target})`, r.status === 'built', `${r.status}: ${r.summary}`);
    if (r.status === 'built') {
      const diff = sameTree(p.dafny.outForTarget(build.target), specPaths(REPO, name).dafny.outForTarget(build.target));
      step('compiled output matches commit', diff === null,
        diff ?? 'identical — committed code is what the verified spec compiles to');
    }
  }
  if (committed?.current_phase === 'validate') {
    const r = runValidate(root, name, { advance: false });
    step('validate', r.status === 'passed', `${r.status}: ${r.summary}${r.blockers.length ? ` — ${r.blockers.join('; ')}` : ''}`);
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
