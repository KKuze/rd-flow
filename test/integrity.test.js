// Integration tests for gates, staleness, overrides, and timeouts.
// Fake `tlc` / `dafny` scripts are dropped into .formal/tools/bin so
// resolveTool picks them up — no real toolchain needed.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { install } from '../src/installer/install.js';
import * as workflow from '../src/services/workflow.js';
import * as tla from '../src/services/tla.js';
import * as dafny from '../src/services/dafny.js';
import * as impl from '../src/services/implementation.js';
import { readManifest } from '../src/services/status.js';
import { specPaths } from '../src/services/paths.js';

const SPEC = 'demo';
let root;
let logs;

function fakeTool(name, body) {
  const bin = path.join(root, '.formal', 'tools', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const f = path.join(bin, name);
  fs.writeFileSync(f, `#!/usr/bin/env bash\n${body}\n`);
  fs.chmodSync(f, 0o755);
}

const TLC_PASS = `echo "Model checking completed. No error has been found."
echo "10 states generated, 4 distinct states found, 0 states left on queue."
exit 0`;
const TLC_VIOLATION = `echo "Error: Invariant Inv is violated."
exit 12`;
const DAFNY_OK = `case "$1" in
  verify) echo "Dafny program verifier finished with 3 verified, 0 errors"; exit 0 ;;
  build)
    for a in "$@"; do case "$a" in --output:*) out="\${a#--output:}" ;; esac; done
    mkdir -p "$(dirname "$out")"; echo "# generated" > "$out.py"; exit 0 ;;
esac
exit 0`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-test-'));
  // Silence installer logging.
  logs = console.log;
  console.log = () => {};
  install(root);
  workflow.createSpec(root, SPEC);
  tla.scaffold(root, SPEC);
});

afterEach(() => {
  console.log = logs;
  fs.rmSync(root, { recursive: true, force: true });
});

test('dafny scaffold is gated on a passing TLA+ check', () => {
  assert.throws(() => dafny.scaffold(root, SPEC), /gate for 'dafny-refine' not satisfied[\s\S]*tla is 'pending'/);

  fakeTool('tlc', TLC_VIOLATION);
  assert.equal(tla.runCheck(root, SPEC).status, 'failed');
  assert.throws(() => dafny.scaffold(root, SPEC), /tla is 'failed'/);

  fakeTool('tlc', TLC_PASS);
  const r = tla.runCheck(root, SPEC);
  assert.equal(r.status, 'passed');
  assert.doesNotThrow(() => dafny.scaffold(root, SPEC));
});

test('missing tool records skipped and keeps the gate closed', () => {
  // No fake tlc installed; PATH lookup of a name that cannot exist.
  const prev = process.env.PATH;
  process.env.PATH = '/nonexistent';
  try {
    assert.equal(tla.runCheck(root, SPEC).status, 'skipped');
  } finally {
    process.env.PATH = prev;
  }
  assert.throws(() => dafny.scaffold(root, SPEC), /tla is 'skipped'/);
});

test('editing the model after a pass makes the result stale and closes the gate', () => {
  fakeTool('tlc', TLC_PASS);
  fakeTool('dafny', DAFNY_OK);
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  assert.equal(dafny.runVerify(root, SPEC).status, 'verified');
  assert.equal(workflow.gate(root, SPEC, 'implement').ok, true);

  fs.appendFileSync(specPaths(root, SPEC).tla.model, '\n\\* edited\n');

  const st = workflow.status(root, SPEC);
  assert.equal(st.checks.tla.stale, true);
  assert.equal(st.checks.dafny.stale, false);
  const g = workflow.gate(root, SPEC, 'implement');
  assert.equal(g.ok, false);
  assert.match(g.unmet.join('\n'), /tla result is stale/);
  assert.throws(() => impl.scaffold(root, SPEC), /stale/);

  // Re-running the check refreshes the hash and reopens the gate.
  tla.runCheck(root, SPEC);
  assert.equal(workflow.gate(root, SPEC, 'implement').ok, true);
  assert.doesNotThrow(() => impl.scaffold(root, SPEC));
});

test('editing the Dafny spec invalidates verification', () => {
  fakeTool('tlc', TLC_PASS);
  fakeTool('dafny', DAFNY_OK);
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  dafny.runVerify(root, SPEC);
  fs.appendFileSync(specPaths(root, SPEC).dafny.spec, '\n// edited\n');
  assert.throws(() => dafny.runBuild(root, SPEC, { target: 'py' }), /dafny result is stale/);
});

test('--force passes a closed gate and records the override', () => {
  const r = workflow.advance(root, SPEC, 'implement', { force: true });
  assert.equal(r.gate.overridden, true);
  const m = readManifest(root, SPEC);
  assert.equal(m.current_phase, 'implement');
  assert.equal(m.overrides.length, 1);
  assert.match(m.overrides[0], /forced into 'implement'/);
  const statusMd = fs.readFileSync(specPaths(root, SPEC).statusMd, 'utf8');
  assert.match(statusMd, /## Gate overrides/);
});

test('advance without --force respects gates; ungated phases are free', () => {
  assert.throws(() => workflow.advance(root, SPEC, 'validate'), /gate for 'validate'/);
  assert.doesNotThrow(() => workflow.advance(root, SPEC, 'requirements'));
});

test('a hung tool is reported as timeout, not failed or passed', () => {
  // `exec` so the kill reaches the process holding the stdout pipe.
  fakeTool('tlc', 'exec sleep 10');
  const started = Date.now();
  const r = tla.runCheck(root, SPEC, { timeout: '0.5' });
  assert.equal(r.status, 'timeout');
  assert.ok(Date.now() - started < 5000, 'timeout should fire promptly');
  assert.equal(readManifest(root, SPEC).checks.tla.status, 'timeout');
});

test('timeouts come from config.json and survive re-init', () => {
  const cfgPath = path.join(root, '.formal', 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  assert.equal(cfg.timeouts.tla, 600);
  cfg.timeouts.tla = 0.5;
  fs.writeFileSync(cfgPath, JSON.stringify(cfg));
  install(root);
  assert.equal(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).timeouts.tla, 0.5);

  fakeTool('tlc', 'exec sleep 10');
  assert.equal(tla.runCheck(root, SPEC).status, 'timeout');
});

test('manifest round-trips the new check fields', () => {
  fakeTool('tlc', TLC_PASS);
  tla.runCheck(root, SPEC);
  const c = readManifest(root, SPEC).checks.tla;
  assert.equal(c.status, 'passed');
  assert.equal(c.exit_code, 0);
  assert.equal(typeof c.duration_ms, 'number');
  assert.match(c.inputs_hash, /^sha256:[0-9a-f]{64}$/);
});

test('TLC does not leave a states/ directory in the project', () => {
  fakeTool('tlc', `mkdir -p "$2/states"; ${TLC_PASS}`);
  tla.runCheck(root, SPEC);
  assert.equal(fs.existsSync(path.join(root, 'states')), false);
  assert.equal(fs.existsSync(path.join(specPaths(root, SPEC).tla.dir, 'states')), false);
});

test('reports do not leak absolute local paths', () => {
  fakeTool('tlc', `echo "Parsing file $PWD/model.tla"; echo "home: $HOME/x"; ${TLC_PASS}`);
  tla.runCheck(root, SPEC);
  const report = fs.readFileSync(specPaths(root, SPEC).tla.report, 'utf8');
  assert.match(report, /Parsing file \.\/\.formal\/specs\/demo\/tla\/model\.tla/);
  assert.match(report, /home: ~\/x/);
  assert.equal(report.includes(os.homedir()), false);
});

test('TLC trace-exploration files from a run are removed; flags stay 1.7-compatible', () => {
  const dir = specPaths(root, SPEC).tla.dir;
  fs.writeFileSync(path.join(dir, 'model_TTrace_1.tla'), 'pre-existing, not ours');
  // TLC 1.7.x rejects unknown options, so -noGenerateSpecTE must not be passed.
  fakeTool('tlc', `[[ " $* " == *" -noGenerateSpecTE "* ]] && { echo "Error: unrecognized option: -noGenerateSpecTE"; exit 1; }
touch model_TTrace_1797759155.tla model_TTrace_1797759155.bin
echo "Error: Invariant Inv is violated."; exit 12`);
  assert.equal(tla.runCheck(root, SPEC).status, 'failed');
  const left = fs.readdirSync(dir).filter((f) => f.includes('TTrace'));
  assert.deepEqual(left, ['model_TTrace_1.tla']);
});
