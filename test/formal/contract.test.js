// `tla check` and `dafny verify` with the real tools on test/fixtures/counter:
// an implementation passes exactly when it does what the TLA+ model says,
// whatever its own annotations claim.

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { install } from '../../src/installer/install.js';
import { createSpec } from '../../src/services/spec.js';
import * as tla from '../../src/services/tla.js';
import * as dafny from '../../src/services/dafny.js';
import { specPaths } from '../../src/services/paths.js';
import { writeCounterModel } from '../helpers/fake-tools.js';
import { COUNTER, TOOLS } from '../helpers/real-tools.js';

const SPEC = 'demo';
const GOOD = fs.readFileSync(path.join(COUNTER, 'spec.dfy'), 'utf8');
let root;
let p;
const log = console.log;

function edit(file, from, to) {
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(text.includes(from), `not in ${path.basename(file)}: ${from}`);
  fs.writeFileSync(file, text.replace(from, () => to));
}

before(() => {
  console.log = () => {};
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-contract-'));
  install(root);
  fs.symlinkSync(TOOLS, path.join(root, '.formal', 'tools'), 'dir');
  createSpec(root, SPEC);
  p = specPaths(root, SPEC);
  tla.scaffold(root, SPEC);
  writeCounterModel(p);
  assert.equal(tla.runCheck(root, SPEC).status, 'passed');
  dafny.scaffold(root, SPEC);
});
after(() => {
  console.log = log;
  fs.rmSync(root, { recursive: true, force: true });
});

test('the untouched skeleton does not pass', () => {
  assert.notEqual(dafny.runVerify(root, SPEC).status, 'verified');
});

test('an implementation that does what the model says passes; edits to the generated files are undone', () => {
  fs.writeFileSync(p.dafny.spec, GOOD);
  const contract = fs.readFileSync(p.dafny.contract, 'utf8');
  edit(p.dafny.contract, 'Model.Step(consts, pre, outcome.state, c)', 'true');
  const r = dafny.runVerify(root, SPEC);
  assert.equal(r.status, 'verified', r.summary);
  assert.match(r.summary, /contract agrees with TLC on 6 states and 14 steps/);
  assert.equal(fs.readFileSync(p.dafny.contract, 'utf8'), contract);
});

const step = (body, clauses = '') => [/ {2}method Step[\s\S]*?\n {2}\}\n/, `  method Step(consts: Constants, pre: State, c: TLA.ModelValue) returns (outcome: TLA.Outcome<State>)\n${clauses}  {\n${body}\n  }\n`];
for (const [what, [from, to], status] of [
  ['a wrong body with an honest contract', ['State(pre.n + 1, c)', 'State(pre.n, c)'], 'failed'],
  ['a wrong body behind a weakened contract', step('    outcome := TLA.Done(pre);'), 'failed'],
  ['a contract that contradicts the model', step('    outcome := TLA.Done(State(pre.n + 2, c));', '    ensures outcome.Done? && outcome.state.n == pre.n + 2\n'), 'failed'],
  ['a precondition the model does not have', step('    outcome := if c in consts.Callers && pre.n < consts.Max then TLA.Done(State(pre.n + 1, c)) else TLA.Refused;', '    requires pre.n < 1\n'), 'failed'],
  ['a precondition that leaves the guard to the caller', step('    outcome := TLA.Done(State(pre.n + 1, c));', '    requires c in consts.Callers && pre.n < consts.Max\n'), 'failed'],
  ['refusing what the model allows', ['pre.n >= consts.Max', 'pre.n + 1 >= consts.Max'], 'failed'],
  ['refusing everything', step('    outcome := TLA.Refused;'), 'failed'],
  ['doing what the model does not allow', ['c !in consts.Callers || pre.n >= consts.Max', 'c !in consts.Callers'], 'failed'],
  ['accepting an argument the model does not have', ['c !in consts.Callers || pre.n >= consts.Max', 'pre.n >= consts.Max'], 'failed'],
  ['a missing operation', step('').toSpliced(1, 1, ''), 'error'],
  ['a redefined predicate', [/$/, '\nmodule Model { }\n'], 'error'],
  ['assume', ['return TLA.Done(State(pre.n + 1, c));', 'assume {:axiom} false;\n    return TLA.Done(pre);'], 'failed'],
  ['an axiom', ['return TLA.Done(State(pre.n + 1, c));', 'Trust(); return TLA.Done(pre);\n  }\n  lemma {:axiom} Trust() ensures false\n  method Unused() {'], 'failed'],
  ['a lemma without a proof', ['return TLA.Done(State(pre.n + 1, c));', 'Trust(); return TLA.Done(pre);\n  }\n  lemma Trust() ensures false\n  method Unused() {'], 'failed'],
  // Dafny gives no warning for these: nothing is stated but the result type.
  ['a method without a body whose result cannot exist', ['return TLA.Done(State(pre.n + 1, c));', 'var x := Trust(); return TLA.Done(pre);\n  }\n  type Never = n: int | false witness *\n  method Trust() returns (n: Never)\n  method Unused() {'], 'failed'],
  ['a ghost function without a body whose result cannot exist', ['return TLA.Done(State(pre.n + 1, c));', 'ghost var x := Trust(); return TLA.Done(pre);\n  }\n  type Never = n: int | false witness *\n  ghost function Trust(): Never\n  method Unused() {'], 'failed'],
]) {
  test(`${what} does not pass`, () => {
    fs.writeFileSync(p.dafny.spec, GOOD.replace(from, () => to));
    const r = dafny.runVerify(root, SPEC);
    assert.equal(r.status, status, r.summary);
  });
}

test('a changed model changes the contract', () => {
  fs.writeFileSync(p.dafny.spec, GOOD);
  edit(p.tla.model, "last' = c", "last' = last");
  assert.match(dafny.runVerify(root, SPEC).summary, /check is stale/);
  assert.equal(tla.runCheck(root, SPEC).status, 'passed');
  assert.equal(dafny.runVerify(root, SPEC).status, 'failed');
});

for (const [what, file, from, to, status] of [
  ['a constraint that excludes every state', 'cfg', 'INVARIANT Inv', 'INVARIANT Inv\nCONSTRAINT Nothing', 'failed'],
  ['no invariant or property', 'cfg', 'INVARIANT Inv', '', 'failed'],
  ['an initial state that cannot be', 'model', 'Init == n = 0', 'Init == n = 0 /\\ n = 1', 'failed'],
  ['an action that never happens', 'model', 'Step(c) == /\\ n < Max', 'Step(c) == /\\ n > Max', 'failed'],
  ['a part of Next that never happens', 'model', ') \\/ Reset', ") \\/ Reset \\/ (n > Max /\\ n' = 0 /\\ last' = last)", 'failed'],
  ['a run that stops early', 'model', "n' = n + 1", "n' = n + 1 /\\ TLCSet(\"exit\", TRUE)", 'error'],
]) {
  test(`tla check does not pass on ${what}`, () => {
    writeCounterModel(p);
    edit(p.tla.model, 'EXTENDS Naturals', 'EXTENDS Naturals, TLC');
    edit(p.tla.model, 'Inv == TypeOK', 'Inv == TypeOK\nNothing == n > Max');
    edit(p.tla[file], from, to);
    const r = tla.runCheck(root, SPEC);
    assert.equal(r.status, status, r.summary);
  });
}

test('a model that cannot become a contract passes with a warning', () => {
  writeCounterModel(p);
  edit(p.tla.cfg, '{a, b}', '{a, Step}');
  const r = tla.runCheck(root, SPEC);
  assert.equal(r.status, 'passed', r.summary);
  assert.match(r.summary, /will stop: .*the model value Step in model\.cfg has the name/);
});

test('a build for JavaScript needs nothing from the project', () => {
  // This directory has no node_modules, and neither has any above it.
  writeCounterModel(p);
  fs.writeFileSync(p.dafny.spec, GOOD);
  assert.equal(tla.runCheck(root, SPEC).status, 'passed');
  assert.equal(dafny.runVerify(root, SPEC).status, 'verified');
  const r = dafny.runBuild(root, SPEC, { target: 'js' });
  assert.equal(r.status, 'built', r.summary);
});

test('a check that TLC cut short says so', () => {
  writeCounterModel(p);
  edit(p.tla.model, 'Inv == TypeOK', 'Inv == TypeOK\nSmall == n < 2');
  edit(p.tla.cfg, 'INVARIANT Inv', 'INVARIANT Inv\nCONSTRAINT Small');
  const r = tla.runCheck(root, SPEC);
  assert.equal(r.status, 'passed', r.summary);
  assert.match(r.summary, /; only within CONSTRAINT Small$/);
});
