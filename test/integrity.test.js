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
import { readManifest, updateManifest } from '../src/services/status.js';
import { specPaths } from '../src/services/paths.js';
import { TLC_PASS, fakeTlc, installFakeTools, writeCounterModel } from './helpers/fake-tools.js';

const SPEC = 'demo';
let root;
let logs;

const TLC_VIOLATION = `echo "Error: Invariant Inv is violated."
exit 12`;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-test-'));
  // Silence installer logging.
  logs = console.log;
  console.log = () => {};
  install(root);
  workflow.createSpec(root, SPEC);
  tla.scaffold(root, SPEC);
  writeCounterModel(specPaths(root, SPEC));
  installFakeTools(root);
});

afterEach(() => {
  console.log = logs;
  fs.rmSync(root, { recursive: true, force: true });
});

test('dafny scaffold is gated on a passing TLA+ check', () => {
  assert.throws(() => dafny.scaffold(root, SPEC), /gate for 'dafny-refine' not satisfied[\s\S]*tla is 'pending'/);

  fakeTlc(root, TLC_VIOLATION);
  assert.equal(tla.runCheck(root, SPEC).status, 'failed');
  assert.throws(() => dafny.scaffold(root, SPEC), /tla is 'failed'/);

  fakeTlc(root, TLC_PASS);
  const r = tla.runCheck(root, SPEC);
  assert.equal(r.status, 'passed');
  assert.doesNotThrow(() => dafny.scaffold(root, SPEC));
});

test('missing tool records skipped and keeps the gate closed', () => {
  // Not installed locally; PATH lookup of a name that cannot exist.
  fs.rmSync(path.join(root, '.formal', 'tools'), { recursive: true });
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
  fakeTlc(root, TLC_PASS);
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  assert.equal(dafny.runVerify(root, SPEC).status, 'verified');
  assert.equal(workflow.gate(root, SPEC, 'implement').ok, true);

  fs.appendFileSync(specPaths(root, SPEC).tla.model, '\n\\* edited\n');

  const st = workflow.status(root, SPEC);
  assert.equal(st.checks.tla.stale, true);
  // The contract was derived from the model as it was.
  assert.equal(st.checks.dafny.stale, true);
  const g = workflow.gate(root, SPEC, 'implement');
  assert.equal(g.ok, false);
  assert.match(g.unmet.join('\n'), /tla result is stale/);
  assert.throws(() => impl.scaffold(root, SPEC), /stale/);

  // Re-running the TLA+ check alone is not enough.
  assert.match(dafny.runVerify(root, SPEC).summary, /check is stale/);
  tla.runCheck(root, SPEC);
  assert.equal(workflow.gate(root, SPEC, 'implement').ok, false);
  assert.equal(dafny.runVerify(root, SPEC).status, 'verified');
  assert.equal(workflow.gate(root, SPEC, 'implement').ok, true);
  assert.doesNotThrow(() => impl.scaffold(root, SPEC));
});

test('editing the Dafny spec invalidates verification', () => {
  fakeTlc(root, TLC_PASS);
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  dafny.runVerify(root, SPEC);
  fs.appendFileSync(specPaths(root, SPEC).dafny.spec, '\n// edited\n');
  assert.throws(() => dafny.runBuild(root, SPEC, { target: 'py' }), /dafny result is stale/);
});

test('every file a check can read counts as its input', () => {
  const p = specPaths(root, SPEC);
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  dafny.runVerify(root, SPEC);
  const stale = () => { const c = workflow.status(root, SPEC).checks; return [c.tla.stale, c.dafny.stale]; };
  assert.deepEqual(stale(), [false, false]);
  fs.writeFileSync(path.join(p.dafny.dir, 'lemmas.dfy'), '');
  assert.deepEqual(stale(), [false, true]);
  dafny.runVerify(root, SPEC);
  fs.appendFileSync(p.dafny.contract, '// by hand');
  assert.deepEqual(stale(), [false, true]);
  dafny.runVerify(root, SPEC);
  assert.deepEqual(stale(), [false, false]);
  fs.writeFileSync(path.join(p.tla.dir, 'Extended.tla'), '');
  assert.deepEqual(stale(), [true, true]);
});

test('an unprovable shortcut in any of the Dafny files fails verification', () => {
  const p = specPaths(root, SPEC);
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  fs.writeFileSync(path.join(p.dafny.dir, 'lemmas.dfy'), 'module L {\n  lemma {:axiom} Trust() ensures false {}\n}\n');
  const r = dafny.runVerify(root, SPEC);
  assert.equal(r.status, 'failed');
  assert.match(r.summary, /lemmas\.dfy:2: attribute \{:axiom\}/);
  assert.match(fs.readFileSync(p.dafny.report, 'utf8'), /## Findings\n- lemmas\.dfy:2/);
});

test('a model no contract can be derived from stops the scaffold and the check', () => {
  const p = specPaths(root, SPEC);
  fs.writeFileSync(p.tla.cfg, 'INIT Init\nINVARIANT Inv\n');
  // Said as soon as TLC is done, though its verdict stands.
  const r = tla.runCheck(root, SPEC);
  assert.equal(r.status, 'passed');
  assert.match(r.summary, /no error found.*`dafny scaffold` will stop: cannot derive a contract: .*SPECIFICATION/);
  assert.match(readManifest(root, SPEC).next_action, /will stop: cannot derive/);
  assert.throws(() => dafny.scaffold(root, SPEC), /cannot derive a contract: .*SPECIFICATION/);
  assert.equal(fs.existsSync(p.dafny.spec), false);
});

test('constants the comparison with TLC cannot take are reported by tla check', () => {
  const p = specPaths(root, SPEC);
  const cfg = fs.readFileSync(p.tla.cfg, 'utf8');
  for (const [from, to, expected] of [
    ['Max = 2', 'Max = "c = d"', /Max = "c = d" in model\.cfg: TLC has a str where the translation inferred .*ASSUME/],
    ['{a, b}', '{a, Step}', /the model value Step in model\.cfg has the name of something defined/],
    ['{a, b}', '{a, TypeOK, Print}', /the model value TypeOK, Print in/],
    ['Max = 2', 'Max <- Limit', /Max <- Limit: replacing a constant/],
  ]) {
    fs.writeFileSync(p.tla.cfg, cfg.replace(from, () => to));
    assert.match(tla.runCheck(root, SPEC).summary, expected);
  }
  fs.writeFileSync(p.tla.cfg, cfg);
  assert.doesNotMatch(tla.runCheck(root, SPEC).summary, /will stop/);
});

test('a result counts only for the rd-flow and the tools that gave it', () => {
  const p = specPaths(root, SPEC);
  const log = path.join(root, '.formal', 'tools', 'install-log.json');
  const install = (tla, dafnyVersion) => {
    fs.mkdirSync(path.dirname(log), { recursive: true });
    fs.writeFileSync(log, JSON.stringify({ tools: { tla: { version: '1.0', sha256: tla.repeat(64) }, dafny: { version: dafnyVersion } } }));
  };
  const why = () => { const c = workflow.status(root, SPEC).checks; return [c.tla.why, c.dafny.why, c.dafny_build.why]; };
  const ok = [undefined, undefined, undefined];

  install('a', '4.0');
  tla.runCheck(root, SPEC);
  dafny.scaffold(root, SPEC);
  assert.equal(dafny.runVerify(root, SPEC).status, 'verified');
  assert.equal(dafny.runBuild(root, SPEC, { target: 'py' }).status, 'built');
  assert.deepEqual(why(), ok);
  install('b', '4.0'); // the same version, rebuilt upstream
  assert.deepEqual(why(), ['the TLA+ tools changed since it ran', 'the TLA+ tools changed since it ran', undefined]);
  assert.match(workflow.gate(root, SPEC).unmet.join(), /tla result is stale \(the TLA\+ tools changed/);
  install('a', '4.1');
  assert.deepEqual(why(), [undefined, 'Dafny changed since it ran', 'Dafny changed since it ran']);
  // Not installed here, so there is nothing to compare with.
  fs.rmSync(log);
  assert.deepEqual(why(), ok);

  const manifest = fs.readFileSync(p.manifestYaml, 'utf8');
  updateManifest(root, SPEC, (m) => { m.checks.tla.tools.rd_flow = m.checks.tla.inputs_hash; });
  assert.equal(why()[0], 'rd-flow changed since it ran');
  assert.throws(() => impl.scaffold(root, SPEC), /tla result is stale \(rd-flow changed/);
  fs.writeFileSync(p.manifestYaml, manifest);
  updateManifest(root, SPEC, (m) => { delete m.checks.dafny.tools; });
  assert.match(why()[1], /before rd-flow recorded the tools/);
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
  assert.throws(() => workflow.advance(root, SPEC, 'validate'), /only `rd-flow validate demo` closes a spec/);
  assert.doesNotThrow(() => workflow.advance(root, SPEC, 'requirements'));
});

test('a hung tool is reported as timeout, not failed or passed', () => {
  // `exec` so the kill reaches the process holding the stdout pipe.
  fakeTlc(root, 'exec sleep 10');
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

  fakeTlc(root, 'exec sleep 10');
  assert.equal(tla.runCheck(root, SPEC).status, 'timeout');
});

test('manifest round-trips the new check fields', () => {
  fakeTlc(root, TLC_PASS);
  tla.runCheck(root, SPEC);
  const c = readManifest(root, SPEC).checks.tla;
  assert.equal(c.status, 'passed');
  assert.equal(c.exit_code, 0);
  assert.equal(typeof c.duration_ms, 'number');
  assert.match(c.inputs_hash, /^sha256:[0-9a-f]{64}$/);
});

test('TLC does not leave a states/ directory in the project', () => {
  fakeTlc(root, `mkdir -p "$2/states"; ${TLC_PASS}`);
  tla.runCheck(root, SPEC);
  assert.equal(fs.existsSync(path.join(root, 'states')), false);
  assert.equal(fs.existsSync(path.join(specPaths(root, SPEC).tla.dir, 'states')), false);
});

test('reports do not leak absolute local paths', () => {
  fakeTlc(root, `echo "Parsing file $PWD/model.tla"; echo "home: $HOME/x"; ${TLC_PASS}`);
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
  fakeTlc(root, `[[ " $* " == *" -noGenerateSpecTE "* ]] && { echo "Error: unrecognized option: -noGenerateSpecTE"; exit 1; }
touch model_TTrace_1797759155.tla model_TTrace_1797759155.bin
echo "Error: Invariant Inv is violated."; exit 12`);
  assert.equal(tla.runCheck(root, SPEC).status, 'failed');
  const left = fs.readdirSync(dir).filter((f) => f.includes('TTrace'));
  assert.deepEqual(left, ['model_TTrace_1.tla']);
});
