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
import { runValidate } from '../src/services/validate.js';
import { specPaths } from '../src/services/paths.js';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'verify-formal.js');

const TLC = `#!/usr/bin/env bash
if grep -q BROKEN model.tla; then
  echo "Error: Invariant Inv is violated."
  echo "State 1: counterexample-detail"
  exit 12
fi
echo "Model checking completed. No error has been found."
`;
const DAFNY = `#!/usr/bin/env bash
if [ "$1" = build ]; then
  for arg in "$@"; do case "$arg" in --output:*) echo "compiled" > "\${arg#--output:}.js" ;; esac; done
fi
echo "Dafny program verifier finished with 1 verified, 0 errors"
`;

let root;
let log;

function addSpec(name) {
  workflow.createSpec(root, name);
  tla.scaffold(root, name);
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
  const bin = path.join(root, '.formal', 'tools', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'tlc'), TLC, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'dafny'), DAFNY, { mode: 0o755 });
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
});

test('deleted spec files behind a recorded pass fail', () => {
  const p = addSpec('a');
  fs.rmSync(p.tla.model);
  const r = verify();
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL recorded tla result is current/);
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
  fs.writeFileSync(p.manifestYaml, 'schema_version: 2\n');
  const r = verify();
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL manifest/);
  assert.match(r.out, /# b\n(  ok .*\n)+/);
});

test('mapped code edited after the spec was closed fails', () => {
  const p = addSpec('a');
  impl.scaffold(root, 'a');
  fs.writeFileSync(path.join(root, 'impl.js'), 'one\n');
  fs.writeFileSync(p.implementation.mapping, '| Spec | Code |\n| --- | --- |\n| `dafny/spec.dfy` | `impl.js:1` |\n');
  assert.equal(runValidate(root, 'a').status, 'passed');
  assert.equal(verify().code, 0);
  fs.writeFileSync(path.join(root, 'impl.js'), 'two\n');
  const r = verify();
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL validate — .*impl\.js changed since the spec was closed/);
});
