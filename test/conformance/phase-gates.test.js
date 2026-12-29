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
//   inputsHash(...)           ≡ CurrentInput     (which edits it notices)
//   autoAdvance(..., check)   ≡ AutoAdvance
//   questions.add / answer / withdraw ≡ Ask / Settle
//
// Together with the Dafny proofs this ties the proven properties (INV1–3, INV5,
// verdict soundness) to the code that actually runs.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { interpretTlc } from '../../src/services/tla.js';
import { interpretDafnyVerify, interpretDafnyBuild } from '../../src/services/dafny.js';
import { evaluateGate, enforceGate, autoAdvance, inputsHash } from '../../src/services/integrity.js';
import { install } from '../../src/installer/install.js';
import { createSpec } from '../../src/services/spec.js';
import { specPaths } from '../../src/services/paths.js';
import * as questions from '../../src/services/questions.js';
import { readManifest } from '../../src/services/status.js';
import * as workflow from '../../src/services/workflow.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SPEC_JS = path.join(REPO, '.formal/specs/phase-gates/dafny/out/js/spec.js');

// ------------------------------------------------------------------ load the verified spec

function loadSpec() {
  const ctx = vm.createContext({ require: createRequire(SPEC_JS), console });
  vm.runInContext(`${fs.readFileSync(SPEC_JS, 'utf8')}\n;globalThis.__PG = Gates; globalThis.__D = _dafny;`, ctx);
  return { PG: ctx.__PG, D: ctx.__D, BigNumber: createRequire(SPEC_JS)('bignumber.js') };
}
const { PG, D, BigNumber } = loadSpec();
const F = PG.__default;
const int = (n) => new BigNumber(n);
const str = (s) => D.Seq.UnicodeFromString(s);
const some = (v) => PG.Option.create_Some(v);
const none = () => PG.Option.create_None();

// JS name <-> Dafny constructor
const STATUSES = ['pending', 'passed', 'verified', 'built', 'failed', 'error', 'timeout', 'skipped'];
const PHASES = ['discovery', 'requirements', 'tla-model', 'tla-check', 'dafny-refine', 'dafny-prove', 'dafny-build', 'implement', 'validate'];
const pascal = (s) => s.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('');
const dStatus = (s) => PG.Status[`create_${pascal(s)}`]();
const dPhase = (p) => PG.Phase[`create_${pascal(p)}`]();
const jsStatus = (d) => STATUSES.find((s) => d[`is_${pascal(s)}`]);
const jsPhase = (d) => PHASES.find((p) => d[`is_${pascal(p)}`]);
const KINDS = { exited: 'Exited', missing: 'Missing', timeout: 'TimedOut', error: 'Errored' };
const dKind = (k) => PG.RunKind[`create_${KINDS[k]}`]();
const CHECKS = { tla: 'Tla', dafny: 'Dafny', dafny_build: 'Build' };
const dCheck = (c) => PG.Check[`create_${CHECKS[c]}`]();

const EXIT_CODES = [-1, 0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13, 14, 15, 75, 127, 150, 153, 255];
const run = (kind, exitCode, stdout) => ({ kind, exitCode, stdout, stderr: '', message: 'm', durationMs: 1 });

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
            const out = (completed ? 'Model checking completed. No error has been found.\n' : 'Error: Invariant Inv is violated.\n')
              + (tally ? `9 states generated, ${tally[0]} distinct states found, ${tally[1]} states left on queue.\n` : '');
            const js = interpretTlc(run(kind, code, out), properties).status;
            const dfy = jsStatus(F.InterpretTlc(PG.TlcRun.create_TlcRun(dKind(kind), int(code), completed,
              tally ? some(PG.Tally.create_Tally(...tally.map(int))) : none(), int(properties))));
            assert.equal(js, dfy, `kind=${kind} exit=${code} completed=${completed} tally=${tally} properties=${properties}`);
            n++;
          }
        }
      }
    }
  }
  assert.equal(n, 4 * EXIT_CODES.length * 2 * 5 * 3);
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

// ------------------------------------------------------------------ gates over real files

let root;
const NAME = 'conf';
const CONTENT = {
  tla: ['---- MODULE model ----\n\\* A\n====\n', '---- MODULE model ----\n\\* B\n====\n'],
  dfy: ['module M { } // A\n', 'module M { } // B\n'],
};
// H[check][i]: the real inputs_hash after a run on content i % 2 of the TLA+
// files and content i >> 1 of the Dafny files.
let H;
const WORLDS = [0, 1, 2, 3];
const dfyHash = (check, i) => F.CurrentInput(dState(i & 1, i >> 1), dCheck(check));
const dState = (t, d, recs = [], phase = 'discovery', open = 0) => PG.State.create_State(str(`t${t}`), str(`d${d}`),
  ...[0, 1, 2].map((i) => recs[i] ?? PG.CheckRecord.create_CheckRecord(dStatus('pending'), none())), dPhase(phase), D.Seq.of(), int(open));

function writeInputs(t, d) {
  const p = specPaths(root, NAME);
  fs.writeFileSync(p.tla.model, CONTENT.tla[t]);
  fs.writeFileSync(p.dafny.spec, CONTENT.dfy[d]);
}

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-conf-'));
  const log = console.log;
  console.log = () => {};
  try {
    install(root);
    createSpec(root, NAME);
  } finally {
    console.log = log;
  }
  const p = specPaths(root, NAME);
  fs.mkdirSync(p.tla.dir, { recursive: true });
  fs.mkdirSync(p.dafny.dir, { recursive: true });
  fs.writeFileSync(p.tla.cfg, 'SPECIFICATION Spec\n');
  H = { tla: [], dafny: [], dafny_build: [] };
  for (const i of WORLDS) {
    writeInputs(i & 1, i >> 1);
    for (const check of Object.keys(H)) H[check].push(inputsHash(root, NAME, check));
  }
});

after(() => fs.rmSync(root, { recursive: true, force: true }));

test('inputsHash ≡ CurrentInput: equal for the same contents only', () => {
  for (const check of Object.keys(H)) {
    for (const a of WORLDS) {
      for (const b of WORLDS) {
        assert.equal(H[check][a] === H[check][b], D.areEqual(dfyHash(check, a), dfyHash(check, b)), `${check} ${a} ${b}`);
      }
    }
  }
});

// Record space for one check: status x {no hash, the hash of each content
// that check can tell apart}.
// Statuses: one per equivalence class the gate logic can distinguish —
// never-ran (pending), this check's passing verdict, another check's passing
// verdict, and two non-passing verdicts. (Interpreter tests above cover all 8.)
const GATE_STATUSES = ['pending', 'passed', 'verified', 'built', 'failed', 'skipped'];
const DISTINCT = { tla: [0, 1], dafny: [0, 1, 2, 3], dafny_build: [0, 2] };
function* records(check, statuses) {
  for (const status of statuses) for (const h of [null, ...DISTINCT[check]]) yield { status, h };
}

// manifest.questions, and how many of them are open. evaluateGate gets the
// mixed lists; the tests that go through it get none and a single open one.
const question = (status, i) => ({ id: `Q${i + 1}`, status });
const QUESTIONS = [['answered', 'withdrawn'], ['answered', 'open', 'open']];
const openIn = (qs) => qs.filter((q) => q === 'open').length;

// Enumerate (inputs, tla record, dafny record, build record) and hand each
// world to `fn(jsManifest, dafnyState, label)`, with inputs written to disk.
// `questionSets`: which lists of questions to combine each of them with.
function forEachWorld(fn, questionSets = [[], ['open']]) {
  let worlds = 0;
  for (const t of [0, 1]) {
    for (const d of [0, 1]) {
      writeInputs(t, d);
      for (const tr of records('tla', GATE_STATUSES)) {
        for (const dr of records('dafny', GATE_STATUSES)) {
          for (const br of records('dafny_build', ['pending', 'built', 'failed'])) {
            const jsRec = (r, hashes, extra = {}) => ({
              status: r.status, last_run: null, summary: '', inputs_hash: r.h === null ? null : hashes[r.h], ...extra,
            });
            const dRec = (check, r) => PG.CheckRecord.create_CheckRecord(dStatus(r.status), r.h === null ? none() : some(dfyHash(check, r.h)));
            for (const qs of questionSets) {
              const manifest = {
                spec: NAME,
                current_phase: 'discovery',
                checks: {
                  tla: jsRec(tr, H.tla),
                  dafny: jsRec(dr, H.dafny),
                  dafny_build: jsRec(br, H.dafny_build, { target: 'js' }),
                },
                questions: qs.map(question),
                overrides: [],
              };
              const state = dState(t, d, [dRec('tla', tr), dRec('dafny', dr), dRec('dafny_build', br)], 'discovery', openIn(qs));
              fn(manifest, state, `in=(${t},${d}) tla=${JSON.stringify(tr)} dafny=${JSON.stringify(dr)} build=${JSON.stringify(br)} questions=${qs}`);
              worlds++;
            }
          }
        }
      }
    }
  }
  return worlds;
}

test('evaluateGate ≡ GateOpen, for every phase', () => {
  let cases = 0;
  const worlds = forEachWorld((m, s, label) => {
    for (const phase of PHASES) {
      assert.equal(evaluateGate(root, NAME, phase, m).ok, F.GateOpen(s, dPhase(phase)), `${phase} ${label}`);
      cases++;
    }
  }, QUESTIONS);
  assert.equal(worlds, 4 * 18 * 30 * 9 * QUESTIONS.length);
  assert.equal(cases, worlds * PHASES.length);
});

test('questions.add / answer / withdraw ≡ Ask / Settle', () => {
  const NEW = { question: 'q', example: 'e', options: ['a', 'b'] };
  let s = dState(0, 0);
  const step = (next, label) => {
    s = next;
    const open = readManifest(root, NAME).questions.filter((q) => q.status === 'open').length;
    assert.equal(open, s.dtor_openQuestions.toNumber(), label);
  };
  for (let i = 0; i < 3; i++) {
    questions.add(root, NAME, NEW);
    step(F.Ask(s), `ask ${i}`);
  }
  questions.answer(root, NAME, 'Q2', { answer: 'a', by: 'x' });
  step(F.Settle(s).dtor_value, 'answer Q2');
  assert.throws(() => questions.answer(root, NAME, 'Q2', { answer: 'a', by: 'x' }));
  step(s, 'settling twice changes nothing');
  questions.withdraw(root, NAME, 'Q1', { reason: 'r' });
  step(F.Settle(s).dtor_value, 'withdraw Q1');
  questions.answer(root, NAME, 'Q3', { answer: 'a', by: 'x' });
  step(F.Settle(s).dtor_value, 'answer Q3');
  assert.equal(F.Settle(s).is_None, true);
  assert.throws(() => questions.withdraw(root, NAME, 'Q3', { reason: 'r' }));
});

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

test('autoAdvance ≡ AutoAdvance (incl. D1 stale build, D2 forward only)', () => {
  const TARGET = { tla: 'dafny-refine', dafny: 'dafny-build', dafny_build: 'implement' };
  // Current phases below, at, and beyond every target.
  const FROM = ['discovery', 'dafny-refine', 'dafny-build', 'implement', 'validate'];
  forEachWorld((m, s, label) => {
    for (const from of FROM) {
      const sFrom = PG.State.create_State(s.dtor_tlaInput, s.dtor_dfyInput, s.dtor_tla, s.dtor_dafny, s.dtor_build, dPhase(from), s.dtor_overrides, s.dtor_openQuestions);
      for (const [check, target] of Object.entries(TARGET)) {
        const jsM = { ...structuredClone(m), current_phase: from };
        autoAdvance(root, NAME, jsM, target, 'next', check);
        const dfy = F.AutoAdvance(sFrom, dCheck(check), dPhase(target));
        assert.equal(jsM.current_phase, jsPhase(dfy.dtor_phase), `${from}: ${check}->${target} ${label}`);
      }
    }
  });
});
