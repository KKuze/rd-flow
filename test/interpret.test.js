// Unit tests for the pure verdict interpreters.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constantAssignments, innerModelValues, parseConfig } from '../src/contract/config.js';
import { interpretTlc } from '../src/services/tla.js';
import { TLC_COVERAGE } from './helpers/fake-tools.js';
import { interpretDafnyVerify, interpretDafnyBuild } from '../src/services/dafny.js';

const exited = (exitCode, stdout = '', stderr = '') => ({ kind: 'exited', exitCode, stdout, stderr, durationMs: 1 });

const TLC_OK = `TLC2 Version 2.18
Model checking completed. No error has been found.
  Estimates of the probability that TLC did not check all reachable states
${TLC_COVERAGE}
1,234 states generated, 567 distinct states found, 0 states left on queue.
`;
const tally = (distinct, queued) => TLC_OK.replace('567 distinct', `${distinct} distinct`).replace(', 0 states left', `, ${queued} states left`);

test('tlc: success requires exit 0 and the completion line', () => {
  const v = interpretTlc(exited(0, TLC_OK), 1);
  assert.equal(v.status, 'passed');
  assert.deepEqual(v.stats, { generated: 1234, distinct: 567, queued: 0 });
  assert.match(v.summary, /1234 states generated/);
});

test('tlc: exit 0 without completion line is an error, not a pass', () => {
  assert.equal(interpretTlc(exited(0, 'usage: tlc ...'), 1).status, 'error');
});

test('tlc: a run that checked nothing, or not everything, is not a pass', () => {
  assert.equal(interpretTlc(exited(0, TLC_OK), 0).status, 'failed');
  assert.equal(interpretTlc(exited(0, TLC_OK)).status, 'failed');
  assert.equal(interpretTlc(exited(0, tally(0, 0)), 1).status, 'failed');
  assert.equal(interpretTlc(exited(0, tally(567, 1)), 1).status, 'error');
  assert.equal(interpretTlc(exited(0, 'Model checking completed. No error has been found.'), 1).status, 'error');
});

test('tlc: an action that never happened was not checked', () => {
  const withActions = (...lines) => TLC_OK.replace(/^<Add.*$/m, lines.join('\n'));
  const never = '<Withdraw line 12, col 1 to line 12, col 16 of module model>: 0:0';
  const v = interpretTlc(exited(0, withActions('<Add line 10, col 1 to line 10, col 6 of module model>: 0:1,500', never)), 1);
  assert.equal(v.status, 'failed');
  assert.match(v.summary, /^no reachable state lets Withdraw \(model\.tla:12\) happen/);
  // Used in two places, it is enough that it happens in one.
  assert.equal(interpretTlc(exited(0, withActions(never, never.replace('0:0', '0:3'))), 1).status, 'passed');
  // A part of Next without a name; TLC tells them apart by the position.
  const part = '<Next line 14, col 1 to line 14, col 4 of module model';
  assert.match(interpretTlc(exited(0, withActions(`${part} (15 13 15 40)>: 1:9`, `${part} (16 13 16 40)>: 0:0`)), 1).summary, /lets the part of Next at model\.tla:16:13 happen/);
  // Only the last report counts.
  assert.equal(interpretTlc(exited(0, `${withActions(never)}${TLC_OK}`), 1).status, 'passed');
  assert.equal(interpretTlc(exited(0, TLC_OK.replace(TLC_COVERAGE, '')), 1).status, 'error');
});

test('tlc: invariant violation (exit 12) is failed with the error line', () => {
  const v = interpretTlc(exited(12, 'Error: Invariant Inv is violated.\n10 states generated, 5 distinct states found, 1 states left on queue.\n'));
  assert.equal(v.status, 'failed');
  assert.match(v.summary, /safety property violated: Invariant Inv is violated/);
});

test('tlc: deadlock (exit 11) is failed', () => {
  assert.equal(interpretTlc(exited(11, 'Error: Deadlock reached.')).status, 'failed');
});

test('tlc: parse error (exit 150) is error', () => {
  const v = interpretTlc(exited(150, '', 'Error: parse failed'));
  assert.equal(v.status, 'error');
  assert.match(v.summary, /150/);
});

test('tlc: missing / timeout / error kinds', () => {
  assert.equal(interpretTlc({ kind: 'missing', message: 'x' }).status, 'skipped');
  assert.equal(interpretTlc({ kind: 'timeout', message: 'timed out after 1s' }).status, 'timeout');
  assert.equal(interpretTlc({ kind: 'error', message: 'killed by signal SIGSEGV' }).status, 'error');
});

test('dafny verify: success', () => {
  const v = interpretDafnyVerify(exited(0, '\nDafny program verifier finished with 7 verified, 0 errors\n'));
  assert.equal(v.status, 'verified');
  assert.deepEqual(v.counts, { verified: 7, errors: 0 });
});

test('dafny verify: nothing verified is failed, not a vacuous pass', () => {
  const v = interpretDafnyVerify(exited(0, 'Dafny program verifier finished with 0 verified, 0 errors'));
  assert.equal(v.status, 'failed');
  assert.match(v.summary, /nothing to prove/);
});

test('dafny verify: exit 0 without verifier line is error', () => {
  assert.equal(interpretDafnyVerify(exited(0, '')).status, 'error');
});

test('dafny verify: verification errors (exit 4) are failed', () => {
  const v = interpretDafnyVerify(exited(4, 'spec.dfy(3,4): Error: a postcondition could not be proved\nDafny program verifier finished with 2 verified, 1 error'));
  assert.equal(v.status, 'failed');
  assert.match(v.summary, /2 verified, 1 error/);
});

test('dafny verify: resolution error (exit 2) is error', () => {
  const v = interpretDafnyVerify(exited(2, 'spec.dfy(1,0): Error: unresolved identifier: Foo'));
  assert.equal(v.status, 'error');
  assert.match(v.summary, /parse\/resolution/);
});

test('dafny build: exit 0 with no output files is an error', () => {
  assert.equal(interpretDafnyBuild(exited(0), 'py', 0).status, 'error');
  assert.equal(interpretDafnyBuild(exited(0), 'py', 2).status, 'built');
  assert.equal(interpretDafnyBuild(exited(4), 'py', 0).status, 'failed');
});

test('model.cfg: what stands in a string is not an assignment', () => {
  const a = constantAssignments('A = "c = d"\n B = {x, "y <- z \\" q = 1"} C <- D');
  assert.deepEqual(a.map((x) => [x.name, x.op, x.value]), [['A', '=', '"c = d"'], ['B', '=', '{x, "y <- z \\" q = 1"}'], ['C', '<-', 'D']]);
  assert.deepEqual([...innerModelValues(a)], ['x']);
});

test('model.cfg: what limits the search is kept, and a comment ends where TLC ends it', () => {
  const c = parseConfig('SPECIFICATION Spec \\* note\rINVARIANT Inv\r\nCONSTRAINT Small\nSYMMETRY Perms\nCHECK_DEADLOCK FALSE\n');
  assert.deepEqual([c.specification, c.invariants, c.limits], ['Spec', ['Inv'], ['CONSTRAINT Small', 'SYMMETRY Perms']]);
});
