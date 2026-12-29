// Conformance, see phase-gates.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkGates } from '../../src/services/validate.js';
import { F, root, forEachWorld } from './worlds.js';

// Open questions are a separate blocker in validate.js (checkQuestions), so
// they are left out here.
test('checkGates ≡ ValidateSpec, with and without mapped build output', () => {
  forEachWorld((m, s, label) => {
    for (const used of [[], ['js']]) {
      const blocked = checkGates(root, m, used).some((f) => f.level === 'blocker');
      assert.equal(blocked, F.ValidateSpec(s, used.length > 0).is_None, `used=${used} ${label}`);
    }
  }, [[]]);
});
