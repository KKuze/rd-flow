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

for (const [what, text, message] of [
  ['CHOOSE', model('Init == x = CHOOSE y \\in {1, 2} : TRUE'), /model\.tla:4:.*outside the supported subset/],
  ['a recursive definition', model('RECURSIVE F(_)\nF(n) == IF n = 0 THEN 0 ELSE F(n - 1)\nInit == x = F(3)'), /model\.tla:\d+:.*outside the supported subset/],
  ['a set of functions as a value', model('Init == x = Cardinality([{1} -> {1, 2}])'), /model\.tla:4:.*infinite set/],
  ['a type that cannot be told', model('Init == x = {}'), /model\.tla:\d+:.*cannot tell the type/],
  ['a variable of two types', model('Init == x = 0', "x' = \"a\""), /model\.tla:\d+:.*used both as/],
]) {
  test(`${what} stops the translation with its position`, () => inTemp((dir) => {
    fs.writeFileSync(path.join(dir, 'model.tla'), text);
    assert.throws(() => translate(loadModule(sany(dir)), parseConfig('SPECIFICATION Spec')), message);
  }));
}
