// Conformance, see phase-gates.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoAdvance } from '../../src/services/integrity.js';
import {
  F, dPhase, jsPhase, dCheck, root, NAME, forEachWorld, PG,
} from './worlds.js';

test('autoAdvance ≡ AutoAdvance (incl. D1 stale build, D2 forward only)', () => {
  const TARGET = { tla: 'dafny-refine', dafny: 'dafny-build', dafny_build: 'implement' };
  // Current phases below, at, and beyond every target.
  const FROM = ['discovery', 'dafny-refine', 'dafny-build', 'implement', 'validate'];
  forEachWorld((m, s, label) => {
    for (const from of FROM) {
      const sFrom = PG.State.create_State(s.dtor_tlaInput, s.dtor_dfyInput, s.dtor_tla, s.dtor_dafny, s.dtor_build, dPhase(from), s.dtor_overrides, s.dtor_openQuestions, s.dtor_answers);
      for (const [check, target] of Object.entries(TARGET)) {
        const jsM = { ...structuredClone(m), current_phase: from };
        autoAdvance(root, NAME, jsM, target, 'next', check);
        const dfy = F.AutoAdvance(sFrom, dCheck(check), dPhase(target));
        assert.equal(jsM.current_phase, jsPhase(dfy.dtor_phase), `${from}: ${check}->${target} ${label}`);
      }
    }
  });
});
