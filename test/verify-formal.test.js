// scripts/verify-formal.js against fake tlc/dafny binaries: which committed
// states it must reject, and what it must show when a tool fails.

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { install } from '../src/installer/install.js';
import * as workflow from '../src/services/spec.js';
import * as tla from '../src/services/tla.js';
import * as dafny from '../src/services/dafny.js';
import * as impl from '../src/services/implementation.js';
import { updateManifest } from '../src/services/status.js';
import { inputsHash } from '../src/services/integrity.js';
import { runValidate } from '../src/services/validate.js';
import { specPaths } from '../src/services/paths.js';
import { TLC_PASS, fakeTlc, installFakeTools, fillIn, writeCounterModel } from './helpers/fake-tools.js';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'verify-formal.js');

const TLC = `if grep -q BROKEN model.tla; then
  echo "Error: Invariant Inv is violated."
  echo "State 1: counterexample-detail"
  exit 12
fi
${TLC_PASS}`;

let root;
let log;

function addSpec(name) {
  workflow.createSpec(root, name);
  tla.scaffold(root, name);
  writeCounterModel(specPaths(root, name));
  assert.equal(tla.runCheck(root, name).status, 'passed');
  dafny.scaffold(root, name);
  assert.equal(dafny.runVerify(root, name).status, 'verified');
  assert.equal(dafny.runBuild(root, name, { target: 'js' }).status, 'built');
  return specPaths(root, name);
}

function verify() {
  const r = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-vf-'));
  log = console.log;
  console.log = () => {};
  install(root);
  installFakeTools(root);
  fakeTlc(root, TLC);
});

afterEach(() => {
  console.log = log;
  fs.rmSync(root, { recursive: true, force: true });
});

test('unchanged spec passes', () => {
  addSpec('a');
  const r = verify();
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /VERIFY-FORMAL OK/);
});

test('model edited after its recorded check fails even though TLC still passes', () => {
  const p = addSpec('a');
  fs.appendFileSync(p.tla.model, '\\* edited\n');
  const r = verify();
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL recorded tla result is current/);
  assert.match(r.out, /ok {3}tla check/);
  assert.match(r.out, /FAIL recorded dafny result is current/);
});

test('deleted spec files behind a recorded pass fail', () => {
  const p = addSpec('a');
  fs.rmSync(p.tla.model);
  const r = verify();
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL recorded tla result is current/);
});

test('a generated file edited by hand fails even if its hash was recorded', () => {
  const p = addSpec('a');
  fs.appendFileSync(p.dafny.contract, '// by hand\n');
  updateManifest(root, 'a', (m) => { m.checks.dafny.inputs_hash = inputsHash(root, 'a', 'dafny'); });
  const r = verify();
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL committed contract matches the model — dafny\/contract\.dfy differ/);
});

test('a failing check shows the tool output and later specs still run', () => {
  const p = addSpec('a');
  addSpec('b');
  fs.appendFileSync(p.tla.model, '\\* BROKEN\n');
  const r = verify();
  assert.equal(r.code, 1);
  assert.equal(r.err, '');
  assert.match(r.out, /FAIL tla check — failed: safety property violated/);
  assert.match(r.out, /counterexample-detail/);
  assert.match(r.out, /FAIL dafny build \(js\) — not run/);
  assert.match(r.out, /# b\n(  ok .*\n)+/);
  assert.match(r.out, /VERIFY-FORMAL FAILED/);
});

test('an unreadable manifest is reported and later specs still run', () => {
  const p = addSpec('a');
  addSpec('b');
  fs.writeFileSync(p.manifestYaml, 'schema_version: 4\n');
  const r = verify();
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL manifest/);
  assert.match(r.out, /# b\n(  ok .*\n)+/);
});

test('mapped code edited after the spec was closed fails', () => {
  const p = addSpec('a');
  impl.scaffold(root, 'a');
  fs.writeFileSync(path.join(root, 'impl.js'), 'one\n');
  fillIn(p);
  fs.writeFileSync(p.implementation.mapping, `| Spec | Code |\n| --- | --- |\n${['Start', 'Step', 'Reset'].map((op) => `| \`dafny/spec.dfy::${op}\` | \`impl.js:1\` |\n`).join('')}`);
  assert.equal(runValidate(root, 'a').status, 'passed');
  assert.equal(verify().code, 0);
  fs.writeFileSync(path.join(root, 'impl.js'), 'two\n');
  const r = verify();
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL validate — .*impl\.js changed since the spec was closed/);

  // Stepping back must not make that go away unnoticed.
  updateManifest(root, 'a', (m) => { m.current_phase = 'implement'; });
  assert.match(verify().out, /ok {3}validate — not claimed: the spec was closed before/);
});
