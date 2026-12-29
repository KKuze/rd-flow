// Which lines of a document count as not filled in.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unfilled } from '../src/services/placeholders.js';

const TEMPLATE = '# Title\n\n{{summary}}\n\nHow to use this for {{name}}.\n\n- F1.\n- Term: definition\n';
const lines = (text) => unfilled(text, TEMPLATE).open.map((o) => o.line);

test('empty items, labels and text in parentheses are open', () => {
  for (const line of ['-', '- F1.', '* NF2', '1.', '2)', '- [ ]', '- **INV3**', '- INV1. (e.g. "no two (or more) commits")', '(Trigger / deadline)',
    '- (list things)', '- Property tests:', '- Term: definition', '- F1. (fill in)']) {
    assert.deepEqual(lines(`text\n${line}\n\nmore`), [2], line);
  }
});

test('what somebody wrote is not', () => {
  for (const text of ['- F1. Deposit adds the amount.', '- None', '- L1. None: nothing has to happen eventually.', '- F1.\n  Deposit adds the amount.',
    '- Property tests:\n  - never negative', '- (Q1) Deposits are refused over the limit.', 'Prose (with an aside).', '- F1。入金できる', '```\n-\n(x)\n```',
    '| a | (b) |', '<!--\n- F1.\n-->', '- F1 deposit', '***', '# (heading)']) {
    assert.deepEqual(lines(`text\n${text}\n`), [], text);
  }
});

test('a line that is only a variable is what the author said', () => {
  assert.equal(unfilled('# Title\n\nWhy we do it.\n', TEMPLATE).written, true);
});

test('a document has to say something beyond its template', () => {
  assert.equal(unfilled(TEMPLATE.replace('{{summary}}', '(fill in)'), TEMPLATE).written, false);
  assert.equal(unfilled('# Title\r\n\r\n> note\r\n\r\nHow to use this for a (b).\r\n<!-- mine -->\r\n', TEMPLATE).written, false);
  assert.equal(unfilled('# Title\n\n- F1. Deposit.\n', TEMPLATE).written, true);
});
