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
import { runValidate } from '../src/services/validate.js';
import { readManifest } from '../src/services/status.js';
import { evaluateGate } from '../src/services/integrity.js';
import { specPaths } from '../src/services/paths.js';
import { RECORDINGS, TLC_PASS, dafnyVerified, fakeDafny, fakeTlc, installFakeTools, writeCounterModel } from './helpers/fake-tools.js';

const SPEC = 'demo';
const GATED = new Set(['dafny-refine', 'dafny-prove', 'dafny-build', 'implement', 'validate']);
let root;
let log;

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
  writeCounterModel(specPaths(root, SPEC));
  installFakeTools(root);
});

afterEach(() => {
  console.log = log;
  fs.rmSync(root, { recursive: true, force: true });
});

test('counter-example 1: dafny verify does not skip an unchecked TLA+ model', () => {
  dafny.scaffold(root, SPEC, { force: true }); // forced into dafny-refine (recorded)
  // There is no contract to verify against until the model is checked.
  assert.equal(dafny.runVerify(root, SPEC).status, 'error');
  assert.equal(assertEntrySound(['dafny-refine']).current_phase, 'dafny-refine');
  // Nor does a Dafny pass count once TLC has rejected the model again.
  tla.runCheck(root, SPEC);
  assert.equal(dafny.runVerify(root, SPEC).status, 'verified');
  workflow.advance(root, SPEC, 'dafny-refine');
  fakeTlc(root, 'exit 12');
  tla.runCheck(root, SPEC);
  assert.equal(dafny.runVerify(root, SPEC).status, 'error');
  assert.equal(readManifest(root, SPEC).current_phase, 'dafny-refine');
});

test('counter-example 2: a model edited while TLC runs does not advance the phase', () => {
  // The fake TLC edits model.tla mid-run (cwd is the tla/ dir), then passes.
  fakeTlc(root, `echo '\\* edited during run' >> model.tla; ${TLC_PASS}`);
  const r = tla.runCheck(root, SPEC);
  assert.equal(r.status, 'passed');
  const m = assertEntrySound();
  assert.equal(m.current_phase, 'tla-model');
  assert.equal(workflow.status(root, SPEC).checks.tla.stale, true);
});

test('counter-example 3: a forced build does not carry the spec into implement', () => {
  dafny.scaffold(root, SPEC, { force: true });
  const r = dafny.runBuild(root, SPEC, { target: 'py', force: true });
  assert.equal(r.status, 'built');
  const m = assertEntrySound(['dafny-refine']);
  assert.notEqual(m.current_phase, 'implement');
  assert.match(m.next_action, /gate for 'implement' is closed/);
});

test('happy path: automatic transitions still advance through open gates', () => {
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
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  const staleHash = inputsHash(root, SPEC, 'dafny_build'); // build "started" on this spec.dfy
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

// The conformance test compares rd-flow's functions with the verified spec;
// these cover how the services put them together.

test('a build that fails verification or produces nothing is not a build', () => {
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  dafny.runVerify(root, SPEC);
  for (const build of ['exit 4', 'exit 0']) {
    fakeDafny(root, { build });
    assert.notEqual(dafny.runBuild(root, SPEC, { target: 'py' }).status, 'built');
    assert.equal(readManifest(root, SPEC).current_phase, 'dafny-build');
  }
  assert.match(runValidate(root, SPEC).blockers.join('\n'), /Dafny build error for target 'py'/);
});

test('a file edited while Dafny runs is not credited', () => {
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  fakeDafny(root, { verify: `echo '// edited during run' >> "${specPaths(root, SPEC).dafny.spec}"; ${dafnyVerified()}` });
  assert.equal(dafny.runVerify(root, SPEC).status, 'verified');
  assert.equal(workflow.status(root, SPEC).checks.dafny.stale, true);
  assert.equal(assertEntrySound().current_phase, 'dafny-refine');
});

test('model.cfg is an input of the TLA+ check', () => {
  tla.runCheck(root, SPEC);
  fs.appendFileSync(specPaths(root, SPEC).tla.cfg, '\\* edited\n');
  assert.equal(workflow.status(root, SPEC).checks.tla.stale, true);
});

test('a contract that differs from TLC fails, however good the proof', () => {
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  // TLC now reports one step less than the contract allows.
  const probe = path.join(root, 'probe2.dot');
  const text = fs.readFileSync(path.join(RECORDINGS, 'probe2.dot'), 'utf8');
  const edge = text.match(/^-?\d+ -> -?\d+ .*Step.*$/m)[0];
  fs.writeFileSync(probe, text.replace(edge, ''));
  fakeTlc(root, TLC_PASS, { 'probe2.dot': probe });
  const r = dafny.runVerify(root, SPEC);
  assert.equal(r.status, 'failed');
  assert.match(r.summary, /the translated contract differs from TLC: Step .*allowed by the contract but not a step in TLC/);
});
