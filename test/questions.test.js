// Questions about ambiguous requirements: what a question must contain, that
// an open one closes the gates, and that its answer reaches the requirements.

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { install } from '../src/installer/install.js';
import { parseManifest, serializeManifest } from '../src/services/manifest.js';
import { specPaths } from '../src/services/paths.js';
import * as dafny from '../src/services/dafny.js';
import * as impl from '../src/services/implementation.js';
import { origin } from '../src/services/integrity.js';
import * as questions from '../src/services/questions.js';
import { updateManifest } from '../src/services/status.js';
import * as tla from '../src/services/tla.js';
import { runValidate } from '../src/services/validate.js';
import * as workflow from '../src/services/workflow.js';
import { PHASE_ORDER } from '../src/workflow/phases.js';
import { installFakeTools, writeCounterModel } from './helpers/fake-tools.js';

const BIN = fileURLToPath(new URL('../bin/rd-flow.js', import.meta.url));
const name = 'demo';
const Q = {
  question: 'May the same person approve a returned request again?',
  example: 'Sato approves, it is returned and resubmitted, Sato approves',
  options: ['yes, it is paid', 'no, someone else must'],
};
const GATED = ['dafny-refine', 'dafny-prove', 'dafny-build', 'implement', 'validate'];

let root;
let p;
const log = console.log;

beforeEach(() => {
  console.log = () => {};
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-questions-'));
  p = specPaths(root, name);
  install(root);
  workflow.createSpec(root, name);
});
afterEach(() => {
  console.log = log;
  fs.rmSync(root, { recursive: true, force: true });
});

const phase = () => workflow.status(root, name).manifest.current_phase;
const gateOpen = (to) => workflow.gate(root, name, to).ok;
const cite = (id) => fs.appendFileSync(p.requirements, `\n- F9 (${id}).\n`);
function checked() {
  tla.scaffold(root, name);
  writeCounterModel(p);
  installFakeTools(root);
  assert.equal(tla.runCheck(root, name).status, 'passed');
  dafny.scaffold(root, name);
  assert.equal(dafny.runVerify(root, name).status, 'verified');
}

test('a question needs an example and two different options', () => {
  const refused = (change, pattern) => assert.throws(() => questions.add(root, name, { ...Q, ...change }), pattern);
  refused({ question: ' ' }, /missing question/);
  refused({ example: undefined }, /missing example/);
  refused({ options: undefined }, /at least two different options/);
  refused({ options: ['same', ' same '] }, /at least two different options/);
  refused({ options: ['a', ''] }, /missing option/);
  for (const recommended of [0, 3, 1.5, NaN]) refused({ recommended }, /number of an option \(1-2\)/);
  assert.deepEqual(questions.list(root, name).questions, []);
});

test('an open question closes every gate after the TLA+ phases, and only those', () => {
  checked();
  for (const to of PHASE_ORDER) assert.equal(gateOpen(to), true, to);
  questions.add(root, name, Q);
  for (const to of PHASE_ORDER) assert.equal(gateOpen(to), !GATED.includes(to), to);
  assert.throws(() => workflow.advance(root, name, 'implement'), /waiting for an answer to Q1/);
  assert.throws(() => dafny.runBuild(root, name, { target: 'js' }), /waiting for an answer to Q1/);

  questions.add(root, name, Q);
  questions.answer(root, name, 'Q1', { answer: 'no', by: 'accounting' });
  assert.match(workflow.gate(root, name).unmet.join(), /waiting for an answer to Q2/, 'one of two is still open');
  questions.withdraw(root, name, 'Q2', { reason: 'same as Q1' });
  for (const to of PHASE_ORDER) assert.equal(gateOpen(to), !GATED.includes(to), `${to}: the model was checked before the answer`);
  assert.equal(tla.runCheck(root, name).status, 'passed');
  for (const to of PHASE_ORDER) assert.equal(gateOpen(to), true, `${to}: the proof still holds`);
});

test('an answer makes the TLA+ result stale, withdrawing does not', () => {
  checked();
  const why = () => { const { tla: t, dafny: d } = workflow.status(root, name).checks; return [t.why, d.why]; };
  questions.add(root, name, Q);
  questions.withdraw(root, name, 'Q1', { reason: 'duplicate' });
  assert.deepEqual(why(), [undefined, undefined]);
  questions.add(root, name, Q);
  questions.answer(root, name, 'Q2', { answer: 'no', by: 'accounting' });
  assert.deepEqual(why(), ['a question was answered since it ran', undefined]);
  assert.match(workflow.gate(root, name).unmet.join(), /tla result is stale \(a question was answered since it ran\)/);
  assert.match(dafny.runVerify(root, name).summary, /check is stale/);
});

test('a TLA+ run that started before the answer does not count', () => {
  checked();
  questions.add(root, name, Q);
  const before = origin(root, name, 'tla', workflow.status(root, name).manifest);
  questions.answer(root, name, 'Q1', { answer: 'no', by: 'accounting' });
  updateManifest(root, name, (m) => { Object.assign(m.checks.tla, before); });
  assert.equal(gateOpen('implement'), false);
});

test('a passing check does not move the phase past an open question', () => {
  questions.add(root, name, Q);
  tla.scaffold(root, name);
  writeCounterModel(p);
  installFakeTools(root);
  const before = phase();
  assert.equal(tla.runCheck(root, name).status, 'passed', 'the model can be checked while a question is open');
  assert.equal(phase(), before);
  assert.match(workflow.status(root, name).manifest.next_action, /waiting for an answer to Q1/);
  questions.answer(root, name, 'Q1', { answer: 'no', by: 'accounting' });
  tla.runCheck(root, name);
  assert.equal(phase(), 'dafny-refine');
});

test('--force does not pass an open question', () => {
  checked();
  questions.add(root, name, Q);
  const before = fs.readFileSync(p.manifestYaml, 'utf8');
  for (const forced of [
    ...GATED.slice(0, -1).map((to) => () => workflow.advance(root, name, to, { force: true })),
    () => dafny.scaffold(root, name, { force: true }),
    () => dafny.runBuild(root, name, { target: 'js', force: true }),
    () => impl.scaffold(root, name, { force: true }),
  ]) assert.throws(forced, /waiting for an answer to Q1[\s\S]*--force does not pass them/);
  assert.equal(fs.readFileSync(p.manifestYaml, 'utf8'), before);
  workflow.advance(root, name, 'requirements');
  assert.throws(() => workflow.advance(root, name, 'validate', { force: true }), /only `rd-flow validate/);
});

test('a settled question stays settled, and unknown ones are refused', () => {
  questions.add(root, name, Q);
  assert.throws(() => questions.answer(root, name, 'Q2', { answer: 'no', by: 'x' }), /no question 'Q2'/);
  assert.throws(() => questions.answer(root, name, 'Q1', { answer: '', by: 'x' }), /missing answer/);
  assert.throws(() => questions.answer(root, name, 'Q1', { answer: 'no' }), /who answered/);
  assert.throws(() => questions.withdraw(root, name, 'Q1', {}), /missing reason/);
  assert.equal(questions.list(root, name).open, 1);
  questions.answer(root, name, 'Q1', { answer: 'no', by: 'accounting' });
  assert.throws(() => questions.answer(root, name, 'Q1', { answer: 'yes', by: 'x' }), /already answered/);
  assert.throws(() => questions.withdraw(root, name, 'Q1', { reason: 'x' }), /already answered/);
});

test('validation needs every question settled and every answer cited', () => {
  checked();
  const questionBlockers = () => runValidate(root, name).blockers.filter((b) => /Q\d/.test(b));
  assert.match(runValidate(root, name).notes.join(), /No question was asked/);
  questions.add(root, name, Q);
  assert.match(questionBlockers().join(), /Q1 is waiting for an answer/);
  questions.answer(root, name, 'Q1', { answer: 'no', by: 'accounting' });
  cite('Q10');
  assert.deepEqual(questionBlockers(), ['requirements.md does not cite Q1 — write its answer there, with the id']);
  cite('Q1');
  assert.deepEqual(questionBlockers(), []);
  questions.add(root, name, Q);
  questions.withdraw(root, name, 'Q2', { reason: 'duplicate' });
  const r = runValidate(root, name);
  assert.deepEqual(r.blockers.filter((b) => /Q\d/.test(b)), []);
  assert.match(r.notes.join(), /Q2 was withdrawn without an answer: duplicate/);
});

test('a manifest cannot settle a question by a typo, a missing answer or a gap', () => {
  questions.add(root, name, Q);
  const m = workflow.status(root, name).manifest;
  const broken = (change, pattern) => {
    const copy = structuredClone(m);
    change(copy);
    assert.throws(() => parseManifest(serializeManifest(copy)), pattern);
  };
  broken((c) => { c.questions[0].status = 'anwsered'; }, /status 'anwsered' is not one of/);
  broken((c) => { c.questions[0].status = 'answered'; }, /answer must be a non-empty string/);
  broken((c) => { c.questions[0].status = 'withdrawn'; }, /reason must be a non-empty string/);
  broken((c) => { c.questions[0].id = 'Q2'; }, /id must be 'Q1'/);
  broken((c) => { delete c.questions; }, /questions must be a list/);
});

test('command line: add, list, answer, withdraw', () => {
  const cli = (...args) => {
    const r = spawnSync(process.execPath, [BIN, 'question', ...args], { cwd: root, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const add = ['add', name, '--ask', Q.question, '--example', Q.example, '--option', Q.options[0], '--option', Q.options[1]];
  assert.equal(cli(...add, '--recommend', '2').code, 0);
  assert.equal(cli(...add).code, 0);
  assert.equal(cli(...add, '--option').code, 1);
  assert.equal(cli('answer', name, '--text', 'no').code, 1);
  assert.equal(cli('answer', name, 'Q1', '--text', 'no', '--by', 'accounting').code, 0);
  assert.equal(cli('withdraw', name, 'Q2', '--reason', 'duplicate').code, 0);
  assert.equal(cli('drop', name, 'Q2').code, 1);
  const { out } = cli('list', name);
  for (const part of [Q.example, 'Option 2 (recommended): no', 'Answer (accounting): no', 'Withdrawn: duplicate']) assert.ok(out.includes(part), part);
  assert.equal(JSON.parse(cli('list', name, '--json').out).open, 0);
  assert.ok(fs.readFileSync(p.statusMd, 'utf8').includes(Q.example));
});
