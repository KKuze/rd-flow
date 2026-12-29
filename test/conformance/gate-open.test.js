// Conformance, see phase-gates.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateGate } from '../../src/services/integrity.js';
import {
  F, PHASES, dPhase, root, NAME, QUESTIONS, forEachWorld,
} from './worlds.js';

test('evaluateGate ≡ GateOpen, for every phase', () => {
  let cases = 0;
  const worlds = forEachWorld((m, s, label) => {
    for (const phase of PHASES) {
      assert.equal(evaluateGate(root, NAME, phase, m).ok, F.GateOpen(s, dPhase(phase)), `${phase} ${label}`);
      cases++;
    }
  }, QUESTIONS);
  assert.equal(worlds, 4 * 30 * 30 * 9 * QUESTIONS.length);
  assert.equal(cases, worlds * PHASES.length);
});
