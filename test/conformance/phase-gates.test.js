// Conformance: the hand-written JavaScript vs the *verified* Dafny spec.
//
// .formal/specs/phase-gates/dafny/gates.dfy is proven with `dafny verify`
// and compiled with `rd-flow dafny build phase-gates --target js`. This test
// loads that compiled output and checks that rd-flow's real implementation
// computes the same answer for every input in a finite but complete space:
//
//   interpretTlc / interpretDafnyVerify / interpretDafnyBuild
//       ≡ InterpretTlc / InterpretDafnyVerify / InterpretDafnyBuild
//   evaluateGate(...).ok      ≡ GateOpen
//   enforceGate(..., force)   ≡ Enter            (refused / overridden)
//   origin(...)               ≡ CurrentInput     (which edits and answers it notices)
//   autoAdvance(..., check)   ≡ AutoAdvance
//   checkGates(..., used)     ≡ ValidateSpec     (blocks / closes)
//   questions.add / answer / withdraw ≡ Ask / Settle
//
// evaluateGate, enforceGate, autoAdvance and checkGates are in the gate-*.test.js files.
//
// Together with the Dafny proofs this ties the proven properties (INV1–3, INV5–6,
// verdict soundness) to the code that actually runs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretTlc } from '../../src/services/tla.js';
import { interpretDafnyVerify, interpretDafnyBuild } from '../../src/services/dafny.js';
import { origin } from '../../src/services/integrity.js';
import * as questions from '../../src/services/questions.js';
import { readManifest } from '../../src/services/status.js';
import * as workflow from '../../src/services/workflow.js';
import {
  REPO, F, int, some, none, jsStatus, KINDS, dKind, dCheck, EXIT_CODES, run, root, NAME, H, WORLDS, dfyHash, dState, count, PG, D,
} from './worlds.js';

// ------------------------------------------------------------------ artefact freshness

test('compiled spec is built from the current, verified spec.dfy', () => {
  const st = workflow.status(REPO, 'phase-gates');
  assert.equal(st.checks.dafny.passing && !st.checks.dafny.stale, true,
    'spec.dfy changed or is unverified — run `node bin/rd-flow.js dafny verify phase-gates`');
  assert.equal(st.checks.dafny_build.passing && !st.checks.dafny_build.stale, true,
    'out/js is stale — run `node bin/rd-flow.js dafny build phase-gates --target js`');
  assert.equal(st.manifest.checks.dafny_build.target, 'js');
});

// ------------------------------------------------------------------ verdicts

test('interpretTlc ≡ InterpretTlc', () => {
  let n = 0;
  for (const kind of Object.keys(KINDS)) {
    for (const code of EXIT_CODES) {
      for (const completed of [false, true]) {
        for (const tally of [null, [0, 0], [5, 0], [5, 1], [0, 1]]) {
          for (const properties of [0, 1, 2]) {
           for (const idle of [null, 0, 1, 2]) {
            const coverage = idle === null ? '' : ['The coverage statistics at 2026-01-01 00:00:00', '<Init line 1, col 1 to line 1, col 4 of module model>: 1:1',
              ...[2, 3].map((line, i) => `<A${line} line ${line}, col 1 to line ${line}, col 4 of module model>: 0:${i < idle ? 0 : 7}`), 'End of statistics.', ''].join('\n');
            const out = (completed ? 'Model checking completed. No error has been found.\n' : 'Error: Invariant Inv is violated.\n')
              + (tally ? `9 states generated, ${tally[0]} distinct states found, ${tally[1]} states left on queue.\n` : '') + coverage;
            const js = interpretTlc(run(kind, code, out), properties).status;
            const dfy = jsStatus(F.InterpretTlc(PG.TlcRun.create_TlcRun(dKind(kind), int(code), completed,
              tally ? some(PG.Tally.create_Tally(...tally.map(int))) : none(), int(properties), idle === null ? none() : some(int(idle)))));
            assert.equal(js, dfy, `kind=${kind} exit=${code} completed=${completed} tally=${tally} properties=${properties} idle=${idle}`);
            n++;
           }
          }
        }
      }
    }
  }
  assert.equal(n, 4 * EXIT_CODES.length * 2 * 5 * 3 * 4);
});

test('interpretDafnyVerify ≡ InterpretDafnyVerify', () => {
  const COUNTS = [null, [0, 0], [3, 0], [0, 1], [2, 1], [5, 3]];
  for (const kind of Object.keys(KINDS)) {
    for (const code of EXIT_CODES) {
      for (const c of COUNTS) {
        const out = c ? `Dafny program verifier finished with ${c[0]} verified, ${c[1]} error${c[1] === 1 ? '' : 's'}\n` : '';
        const js = interpretDafnyVerify(run(kind, code, out)).status;
        const counts = c ? PG.Option.create_Some(PG.Counts.create_Counts(int(c[0]), int(c[1]))) : PG.Option.create_None();
        const dfy = jsStatus(F.InterpretDafnyVerify(PG.DafnyRun.create_DafnyRun(dKind(kind), int(code), counts)));
        assert.equal(js, dfy, `kind=${kind} exit=${code} counts=${JSON.stringify(c)}`);
      }
    }
  }
});

test('interpretDafnyBuild ≡ InterpretDafnyBuild', () => {
  for (const kind of Object.keys(KINDS)) {
    for (const code of EXIT_CODES) {
      for (const files of [0, 1, 11]) {
        const js = interpretDafnyBuild(run(kind, code, ''), 'js', files).status;
        const dfy = jsStatus(F.InterpretDafnyBuild(PG.BuildRun.create_BuildRun(dKind(kind), int(code), int(files))));
        assert.equal(js, dfy, `kind=${kind} exit=${code} files=${files}`);
      }
    }
  }
});

// ------------------------------------------------------------------ over real files

test('inputsHash ≡ CurrentInput: equal for the same contents only', () => {
  for (const check of Object.keys(H)) {
    for (const a of WORLDS) {
      for (const b of WORLDS) {
        assert.equal(H[check][a] === H[check][b], D.areEqual(dfyHash(check, a), dfyHash(check, b)), `${check} ${a} ${b}`);
      }
    }
  }
});

test('questions.add / answer / withdraw ≡ Ask / Settle', () => {
  const NEW = { question: 'q', example: 'e', options: ['a', 'b'] };
  let s = dState(0, 0);
  const step = (next, label) => {
    s = next;
    const m = readManifest(root, NAME);
    assert.equal(count(m.questions.map((q) => q.status), 'open'), s.dtor_openQuestions.toNumber(), label);
    assert.equal(origin(root, NAME, 'tla', m).answers, F.CurrentInput(s, dCheck('tla')).dtor_answers.dtor_value.toNumber(), label);
  };
  for (let i = 0; i < 3; i++) {
    questions.add(root, NAME, NEW);
    step(F.Ask(s), `ask ${i}`);
  }
  questions.answer(root, NAME, 'Q2', { answer: 'a', by: 'x' });
  step(F.Settle(s, true).dtor_value, 'answer Q2');
  assert.throws(() => questions.answer(root, NAME, 'Q2', { answer: 'a', by: 'x' }));
  step(s, 'settling twice changes nothing');
  questions.withdraw(root, NAME, 'Q1', { reason: 'r' });
  step(F.Settle(s, false).dtor_value, 'withdraw Q1');
  questions.answer(root, NAME, 'Q3', { answer: 'a', by: 'x' });
  step(F.Settle(s, true).dtor_value, 'answer Q3');
  assert.equal(F.Settle(s, true).is_None, true);
  assert.throws(() => questions.withdraw(root, NAME, 'Q3', { reason: 'r' }));
});
