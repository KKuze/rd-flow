// Conformance, see phase-gates.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enforceGate } from '../../src/services/integrity.js';
import {
  F, PHASES, dPhase, root, NAME, forEachWorld,
} from './worlds.js';

test('enforceGate ≡ Enter (refused / allowed / overridden)', () => {
  forEachWorld((m, s, label) => {
    for (const phase of PHASES) {
      for (const force of [false, true]) {
        const dfy = F.Enter(s, dPhase(phase), force);
        let js;
        try {
          js = enforceGate(root, NAME, phase, m, { force });
        } catch {
          js = null;
        }
        assert.equal(js === null, dfy.is_None, `refused? ${phase} force=${force} ${label}`);
        if (js) {
          assert.equal(js.overridden, dfy.dtor_value.dtor_overrides.length === 1, `override ${phase} force=${force} ${label}`);
        }
      }
    }
  });
});
