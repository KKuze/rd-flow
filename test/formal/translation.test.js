// TLA+ → Dafny with the real tools: what the translation accepts, that it
// refuses the rest with a position, and that comparing it with TLC notices a
// translation that is wrong.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareWithTlc } from '../../src/contract/compare.js';
import { parseConfig } from '../../src/contract/config.js';
import { loadModule } from '../../src/contract/sany.js';
import { translate } from '../../src/contract/translate.js';
import { dafny, sany, tlc } from '../helpers/real-tools.js';

const RICH = path.join(import.meta.dirname, '..', 'fixtures', 'rich');
const config = parseConfig(fs.readFileSync(path.join(RICH, 'model.cfg'), 'utf8'));
const xml = sany(RICH);
const translation = translate(loadModule(xml), config);

function inTemp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-formal-'));
  try { return fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const compare = (t) => compareWithTlc({ translation: t, config, tlaDir: RICH, distinctStates: 3024, tlc, dafny });

test('every supported construct becomes Dafny that verifies, the same every time', () => {
  assert.deepEqual(translate(loadModule(xml), config).model, translation.model);
  assert.deepEqual(translation.operations.map((o) => o.name), ['Send', 'Recv', 'Drop', 'NextStep']);
  inTemp((dir) => {
    const file = path.join(dir, 'model.dfy');
    fs.writeFileSync(file, translation.model);
    const r = dafny(['verify', file]);
    assert.equal(r.exitCode, 0, r.stdout);
  });
});

test('the translation agrees with TLC', () => {
  const r = compare(translation);
  assert.equal(r.status, 'verified', r.summary);
});

// Each stands for a way a translator can be wrong.
for (const [what, from, to] of [
  ['a lost UNCHANGED', ' && (post.match_ == pre.match_))', ')'],
  ['a guard that is too weak', '(pre.r.a < 3)', '(pre.r.a <= 3)'],
  ['a guard that is too strong', '(|pre.q| < 2)', '(|pre.q| < 1)'],
  ['a wrong next value', 'TLA.Tail(pre.q)', 'pre.q'],
  ['a weaker initial state', '(pre.s == {})', 'true'],
  ['a stronger invariant', '(pre.r.a <= 5)', '(pre.r.a <= 1)'],
]) {
  test(`the comparison notices ${what}`, () => {
    const from2 = translation.run.includes(from) ? from : from.replace('(post.match_ == pre.match_)', 'post.match_ == pre.match_');
    assert.ok(translation.run.includes(from2), `not in the translation: ${from}`);
    const r = compare({ ...translation, run: translation.run.replace(from2, () => to) });
    assert.equal(r.status, 'failed', r.summary);
  });
}

const model = (body, next = 'x\' = x') => `---- MODULE model ----\nEXTENDS Integers, Sequences, FiniteSets\nVARIABLE x\n${body}\nNext == ${next}\nSpec == Init /\\ [][Next]_x\n====\n`;
const spec = (text, spec) => text.replace(/Spec == .*/, () => spec);

// files: { 'model.tla': text, … }
const write = (dir, files) => Object.entries(files).forEach(([f, text]) => fs.writeFileSync(path.join(dir, f), text));
const read = (dir, cfg = 'SPECIFICATION Spec') => translate(loadModule(sany(dir)), parseConfig(cfg));

for (const [what, text, message] of [
  ['CHOOSE', model('Init == x = CHOOSE y \\in {1, 2} : TRUE'), /model\.tla:4:.*outside the supported subset/],
  ['a recursive definition', model('RECURSIVE F(_)\nF(n) == IF n = 0 THEN 0 ELSE F(n - 1)\nInit == x = F(3)'), /model\.tla:\d+:.*outside the supported subset/],
  ['a set of functions as a value', model('Init == x = Cardinality([{1} -> {1, 2}])'), /model\.tla:4:.*infinite set/],
  ['asking whether an infinite set is finite', model('Init == x = 0 /\\ IsFiniteSet(Nat)'), /model\.tla:4:.*infinite set/],
  ['a type that cannot be told', model('Init == x = {}'), /model\.tla:\d+:.*cannot tell the type/],
  ['a variable of two types', model('Init == x = 0', "x' = \"a\""), /model\.tla:\d+:.*used both as/],
  ['a primed parameter', model("Init == x = 0\nKeep(v) == v' = v", 'Keep(x)'), /model\.tla:6:14: Keep primes its parameter v/],
  ['UNCHANGED of a parameter', model('Init == x = 0\nKeep(v) == UNCHANGED v', 'Keep(x + 1)'), /model\.tla:6:14: Keep primes its parameter v/],
  ['a parameter primed further down', model("Init == x = 0\nInner(a) == (a + 1)' = 1\nOuter(b) == LET c == b IN Inner(c)", 'Outer(x)'), /primes its parameter/],
  ['a parameter primed through LET', model("Init == x = 0\nOuter(b) == LET c == b IN c' = 1", 'Outer(x)'), /model\.tla:6:15: Outer primes its parameter b/],
  ['a parameter primed in a LET definition', model("Init == x = 0\nOuter(b) == LET c == b' IN c = 1", 'Outer(x)'), /model\.tla:6:15: Outer primes its parameter b/],
  ['a definition primed with its argument', model("Init == x = 0\nPlus(n) == n + 1\nOuter(b) == Plus(b)' = 1", 'Outer(x)'), /model\.tla:7:15: Outer primes its parameter b/],
  ['an invariant inside the specification', spec(model('Init == x = 0'), 'Spec == Init /\\ [][Next]_x /\\ [](x < 2)'), /model\.tla:6:.*neither \[\]\[Next\]_vars nor fairness/],
  ['an invariant behind a definition', spec(model('Init == x = 0\nLow == [](x < 2)'), 'Spec == Init /\\ [][Next]_x /\\ Low'), /model\.tla:5:.*neither \[\]\[Next\]_vars nor fairness/],
  ['a temporal formula that forbids a state', spec(model('Init == x = 0'), 'Spec == Init /\\ [][Next]_x /\\ ((x = 2) ~> FALSE)'), /model\.tla:6:.*neither \[\]\[Next\]_vars nor fairness/],
]) {
  test(`${what} stops the translation with its position`, () => inTemp((dir) => {
    write(dir, { 'model.tla': text });
    assert.throws(() => read(dir), message);
  }));
}

test('a primed parameter is fine where a value is passed', () => inTemp((dir) => {
  write(dir, { 'model.tla': model("Init == x = 0\nIs(v, n) == v = n'", '\\E n \\in {1, 2} : x\' = n /\\ Is(n, n)') });
  assert.match(read(dir).model, /Is\(n, n\)/);
}));

test('a specification may extend another one and add fairness', () => inTemp((dir) => {
  write(dir, { 'model.tla': spec(model('Init == x = 0'), 'Safe == Init /\\ [][Next]_x\nFair == \\A i \\in {1, 2} : WF_x(Next)\nSpec == Safe /\\ Fair /\\ SF_x(Next)') });
  assert.match(read(dir).model, /Not carried over: Fair, SF /);
}));

test("another module's LOCAL definition does not replace the model's own", () => inTemp((dir) => {
  write(dir, {
    'model.tla': model('Init == x = 0\nInv == x <= Two').replace('FiniteSets', 'FiniteSets, helper'),
    'helper.tla': '---- MODULE helper ----\nEXTENDS Naturals\nLOCAL Inv == 1 = 2\nTwo == LET Init == 2 IN Init\n====\n',
  });
  const t = read(dir, 'SPECIFICATION Spec\nINVARIANT Inv');
  assert.match(t.model, /\/\/ Inv — model\.tla:5/);
  assert.doesNotMatch(t.model, /1 == 2/);
  assert.deepEqual(t.initial.map((l) => l.file), ['model']);
}));

test("an action called Start does not take the initial state's place", () => inTemp((dir) => {
  write(dir, { 'model.tla': model("Init == x = 0\nStart == x' = 1\nStop == x' = 0", 'Start \\/ Stop') });
  const t = read(dir);
  assert.deepEqual(t.operations.map((o) => o.name), ['Start_', 'Stop']);
  assert.deepEqual([...t.contract('Impl').matchAll(/^ {2}method (\w+)/gm)].map((m) => m[1]), ['Start', 'Start_', 'Stop']);
}));

test('nested generated variables keep different names', () => inTemp((dir) => {
  write(dir, { 'model.tla': spec(model('D == {[i \\in {7} |-> 0]}').replace("x' = x", "UNCHANGED x"), 'Spec == x \\in [{1, 2} -> D \\cup [{1, 2} -> 0..1]] /\\ [][Next]_x') });
  assert.match(read(dir).model, /k1 in post\.x ==> .*k2 in post\.x\[k1\] ==> \(0 <= post\.x\[k1\]\[k2\] <= 1\)/);
}));

// What TLA+ leaves open must not be provable, what it settles must be.
test('the Dafny definitions say no more than TLA+ and no less', () => inTemp((dir) => {
  const e = (name, body) => `${name}(n) == ${body}`;
  write(dir, {
    'model.tla': model(['f == [i \\in 1..2 |-> i]', 'g == [i \\in 1..2 |-> i]',
      e('SameUnset', 'f[n] = g[n + 1]'), e('SameApply', 'f[n] = g[n]'), e('Zero', '(n \\div 0) = (n % 0)'), e('Ends', 'Head(<<n>>) = Tail(<<n>>)[1]'),
      e('Overlap', 'CASE n <= 2 -> 0 [] n > 2 -> 1 [] n > 1 -> 2'), e('None', 'CASE n = 1 -> 1 [] n = 2 -> 2'),
      e('Other', 'CASE n = 1 -> 1 [] n > 5 -> 6 [] OTHER -> 0'),
      e('Some', '\\E a, b \\in {10, 500}, c \\in {1} : n = a + b + c'), e('Every', '\\A a \\in {10, 500} : a <= n'), e('NoneOf', '\\E a \\in {} : a = n'), e('Between', 'n \\in 1..3'),
      'Init == x = 0', 'Use == SameUnset(x) /\\ SameApply(x) /\\ Zero(x) /\\ Ends(x) /\\ Overlap(x) = 0 /\\ None(x) = 0 /\\ Other(x) = 0 /\\ Some(x) /\\ Every(x) /\\ NoneOf(x) /\\ Between(x)',
    ].join('\n')),
  });
  const claims = {
    provable: ['forall n :: SameApply(n)', 'Overlap(0) == 0', 'Overlap(2) in {0, 2}', 'Overlap(3) in {1, 2}', 'None(2) == 2', 'Other(1) == 1 && Other(6) == 6 && Other(2) == 0',
      'Some(21) && Some(511)', '!Some(20)', 'Every(500) && !Every(499)', 'forall n :: !NoneOf(n)', 'Between(3) && !Between(4)'],
    open: ['SameUnset(5)', '!SameUnset(5)', 'Zero(3)', 'Ends(3)', 'Overlap(3) == 1', 'Overlap(3) == 2', 'None(3) == 1', 'None(3) != 1'],
  };
  const all = [...claims.provable, ...claims.open];
  const t = read(dir, 'SPECIFICATION Spec\nINVARIANT Use').model;
  const first = t.split('\n').length + 2;
  const file = path.join(dir, 'claims.dfy');
  fs.writeFileSync(file, `${t}\nmodule Claims { import opened Model\n${all.map((c, i) => `  lemma L${i}() { assert ${c}; }`).join('\n')}\n}\n`);
  const r = dafny(['verify', '--allow-warnings', file]);
  const failed = new Set([...r.stdout.matchAll(/claims\.dfy\((\d+),\d+\): Error/g)].map((m) => all[Number(m[1]) - first]));
  assert.deepEqual([...failed].sort(), [...claims.open].sort(), r.stdout);
}));

test('Dafny itself reports every other declaration without a body', () => inTemp((dir) => {
  // source.js refuses the constructs for which it does not.
  const forms = ['lemma A() ensures false', 'least lemma B(n: int) ensures false', 'greatest lemma C(n: int) ensures false', 'twostate lemma D() ensures false',
    'method E() ensures false', 'ghost function F(): int ensures false', 'ghost predicate G() ensures false',
    'lemma H() { forall i: int ensures i == i + 1 }', 'method I() { while true }', 'class J { constructor () ensures false }',
    'trait K { static lemma L() ensures false }', 'class M { static method N() ensures false }'];
  const file = path.join(dir, 'forms.dfy');
  fs.writeFileSync(file, `module Forms {\n${forms.join('\n')}\n}\n`);
  const r = dafny(['verify', file]);
  assert.notEqual(r.exitCode, 0);
  const reported = new Set([...r.stdout.matchAll(/forms\.dfy\((\d+),\d+\): Warning: .*(?:bodyless|has no body)/g)].map((m) => forms[Number(m[1]) - 2]));
  assert.deepEqual(forms.filter((f) => !reported.has(f)), [], r.stdout);
}));

// A deep, narrow model: 1,502 states in a row.
const deep = model('Init == x = 0\nUp == x < 1501 /\\ x\' = x + 1', 'Up');
const comparing = (dir, change, distinctStates, extra = {}) => {
  const t = read(dir);
  return compareWithTlc({ translation: { ...t, run: change(t.run) }, config: parseConfig('SPECIFICATION Spec'), tlaDir: dir, distinctStates, tlc, dafny, ...extra });
};

test('a sample of many states reaches the deep ones', () => inTemp((dir) => {
  write(dir, { 'model.tla': deep, 'model.cfg': 'SPECIFICATION Spec\n' });
  const r = comparing(dir, (run) => {
    assert.ok(run.includes('(pre.x < 1501)'));
    return run.replace('(pre.x < 1501)', '(pre.x < 1400)');
  }, 1502);
  assert.equal(r.status, 'failed', r.summary);
  assert.match(r.summary, /is a step in TLC but not in the contract/);
}));

test('a value that occurs in no state still shows that a contract is too weak', () => inTemp((dir) => {
  write(dir, { 'model.tla': model('Init == x = [a |-> {<<1>>}, b |-> [i \\in {1} |-> TRUE]]', 'UNCHANGED x'), 'model.cfg': 'SPECIFICATION Spec\n' });
  assert.equal(comparing(dir, (run) => run, 1).status, 'verified');
  for (const [from, to] of [['post.x == pre.x', 'post.x.a == pre.x.a'], ['post.x == pre.x', 'post.x.b == pre.x.b']]) {
    const r = comparing(dir, (run) => { assert.ok(run.includes(from)); return run.replaceAll(from, to); }, 1);
    assert.equal(r.status, 'failed', r.summary);
  }
}));

test('a comparison that takes too long is a timeout', () => inTemp((dir) => {
  write(dir, { 'model.tla': deep, 'model.cfg': 'SPECIFICATION Spec\n' });
  assert.equal(comparing(dir, (run) => run, 1502, { timeLeft: () => 5 }).status, 'timeout');
}));

// Every argument leads to the same state, so only asking about each one shows it.
test('the comparison notices with which arguments an action can happen', () => inTemp((dir) => {
  write(dir, { 'model.tla': model("Init == x = 2\nTake(n) == n <= x /\\ x' = 0", '\\E n \\in 1..3 : Take(n)'), 'model.cfg': 'SPECIFICATION Spec\n' });
  assert.equal(comparing(dir, (run) => run, 2).status, 'verified');
  for (const [to, message] of [['(n <= pre.x + 1)', /Take\(3\) from x = 2 to .* TLC says it cannot happen/], ['(n < pre.x)', /Take\(2\) can happen in x = 2 according to TLC/]]) {
    const r = comparing(dir, (run) => { assert.ok(run.includes('(n <= pre.x)')); return run.replace('(n <= pre.x)', to); }, 2);
    assert.equal(r.status, 'failed');
    assert.match(r.summary, message);
  }
}));

test('definitions the comparison cannot see from outside the model do not stop it', () => inTemp((dir) => {
  write(dir, {
    'helper.tla': "---- MODULE helper ----\nEXTENDS Naturals\nVARIABLE x\nLOCAL Zero == 0\nLOCAL Sizes(k) == k..2\nLOCAL Back(n, m) == x = n /\\ m = n /\\ x' = Zero\nLOCAL Origin == x = Zero\nReturn == \\E n \\in 1..2 : \\E m \\in Sizes(n) : Back(n, m)\nBegin == Origin\n====\n",
    'model.tla': "---- MODULE model ----\nEXTENDS helper\nLOCAL Limits == {1, 2}\nLOCAL Up(i) == x < i /\\ x' = x + 1\nLOCAL Next == (\\E i \\in Limits : Up(i)) \\/ Return\nSpec == Begin /\\ [][Next]_x\n====\n",
    'model.cfg': 'SPECIFICATION Spec\n',
  });
  assert.deepEqual(read(dir).operations.map((o) => o.name), ['Up', 'Back']);
  const r = comparing(dir, (run) => run, 3);
  assert.equal(r.status, 'verified', r.summary);
  assert.equal(comparing(dir, (run) => { assert.ok(run.includes('(m == n)')); return run.replace('(m == n)', '(m >= n)'); }, 3).status, 'failed');
}));
