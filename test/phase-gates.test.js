// Regression tests mirroring the TLA+ model in .formal/specs/phase-gates.
// Each case replays a counter-example from tla/properties.md against the
// real services, and asserts INV3 (EntrySound): a gated phase is entered
// only through an open gate or a recorded override.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { install } from '../src/installer/install.js';
import * as workflow from '../src/services/workflow.js';
import * as tla from '../src/services/tla.js';
import * as dafny from '../src/services/dafny.js';
import { readManifest } from '../src/services/status.js';
import { evaluateGate } from '../src/services/integrity.js';

const SPEC = 'demo';
const GATED = new Set(['dafny-refine', 'dafny-prove', 'dafny-build', 'implement', 'validate']);
let root;
let log;

function fakeTool(name, body) {
  const bin = path.join(root, '.formal', 'tools', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const f = path.join(bin, name);
  fs.writeFileSync(f, `#!/usr/bin/env bash\n${body}\n`);
  fs.chmodSync(f, 0o755);
}

const TLC_PASS = 'echo "Model checking completed. No error has been found."; exit 0';
const DAFNY_OK = `case "$1" in
  verify) echo "Dafny program verifier finished with 1 verified, 0 errors" ;;
  build) for a in "$@"; do case "$a" in --output:*) out="\${a#--output:}" ;; esac; done
         mkdir -p "$(dirname "$out")"; echo x > "$out.py" ;;
esac
exit 0`;

// INV3 EntrySound, checked against the live manifest. `forcedInto` lists
// phases the test deliberately entered with --force.
function assertEntrySound(forcedInto = []) {
  const m = readManifest(root, SPEC);
  if (!GATED.has(m.current_phase) || forcedInto.includes(m.current_phase)) return m;
  const gate = evaluateGate(root, SPEC, m.current_phase, m);
  assert.ok(gate.ok, `in gated phase '${m.current_phase}' with closed gate: ${gate.unmet.join('; ')}`);
  return m;
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-gates-'));
  log = console.log;
  console.log = () => {};
  install(root);
  workflow.createSpec(root, SPEC);
  tla.scaffold(root, SPEC);
});

afterEach(() => {
  console.log = log;
  fs.rmSync(root, { recursive: true, force: true });
});

test('counter-example 1: dafny verify does not skip an unchecked TLA+ model', () => {
  dafny.scaffold(root, SPEC, { force: true }); // forced into dafny-refine (recorded)
  fakeTool('dafny', DAFNY_OK);
  assert.equal(dafny.runVerify(root, SPEC).status, 'verified');
  const m = assertEntrySound(['dafny-refine']);
  assert.equal(m.current_phase, 'dafny-refine');
  assert.match(m.next_action, /gate for 'dafny-build' is closed/);
});

test('counter-example 2: a model edited while TLC runs does not advance the phase', () => {
  // The fake TLC edits model.tla mid-run (cwd is the tla/ dir), then passes.
  fakeTool('tlc', `echo '\\* edited during run' >> model.tla; ${TLC_PASS}`);
  const r = tla.runCheck(root, SPEC);
  assert.equal(r.status, 'passed');
  const m = assertEntrySound();
  assert.equal(m.current_phase, 'tla-model');
  assert.equal(workflow.status(root, SPEC).checks.tla.stale, true);
});

test('counter-example 3: a forced build does not carry the spec into implement', () => {
  dafny.scaffold(root, SPEC, { force: true });
  fakeTool('dafny', DAFNY_OK);
  const r = dafny.runBuild(root, SPEC, { target: 'py', force: true });
  assert.equal(r.status, 'built');
  const m = assertEntrySound(['dafny-refine']);
  assert.notEqual(m.current_phase, 'implement');
  assert.match(m.next_action, /gate for 'implement' is closed/);
});

test('happy path: automatic transitions still advance through open gates', () => {
  fakeTool('tlc', TLC_PASS);
  fakeTool('dafny', DAFNY_OK);
  tla.runCheck(root, SPEC);
  assert.equal(assertEntrySound().current_phase, 'dafny-refine');
  dafny.scaffold(root, SPEC);
  dafny.runVerify(root, SPEC);
  assert.equal(assertEntrySound().current_phase, 'dafny-build');
  dafny.runBuild(root, SPEC, { target: 'py' });
  assert.equal(assertEntrySound().current_phase, 'implement');
});

test('finding D1: a build of an outdated spec.dfy does not advance to implement', async () => {
  const { autoAdvance, inputsHash } = await import('../src/services/integrity.js');
  const { specPaths } = await import('../src/services/paths.js');
  fakeTool('tlc', TLC_PASS);
  fakeTool('dafny', DAFNY_OK);
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  const staleHash = inputsHash(root, SPEC, 'dafny'); // build "started" on this spec.dfy
  fs.appendFileSync(specPaths(root, SPEC).dafny.spec, '\n// edited during build\n');
  dafny.runVerify(root, SPEC); // the new spec.dfy verifies: tla + dafny fresh
  const m = readManifest(root, SPEC);
  m.checks.dafny_build = { status: 'built', last_run: null, summary: '', target: 'py', inputs_hash: staleHash };
  const before = m.current_phase;
  const gate = autoAdvance(root, SPEC, m, 'implement', 'next', 'dafny_build');
  assert.equal(gate.ok, false);
  assert.equal(m.current_phase, before);
  assert.match(gate.unmet.join('\n'), /dafny_build result is not fresh/);
});

test('finding D2: re-running an upstream check never moves the phase backwards', () => {
  fakeTool('tlc', TLC_PASS);
  fakeTool('dafny', DAFNY_OK);
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  dafny.runVerify(root, SPEC);
  dafny.runBuild(root, SPEC, { target: 'py' });
  assert.equal(readManifest(root, SPEC).current_phase, 'implement');
  tla.runCheck(root, SPEC); // TLC again, e.g. after a model tweak
  const m = assertEntrySound();
  assert.equal(m.current_phase, 'implement');
  assert.match(m.next_action, /staying in 'implement'/);
});
