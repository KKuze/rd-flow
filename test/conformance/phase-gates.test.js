// Conformance: the hand-written JavaScript vs the *verified* Dafny spec.
//
// .formal/specs/phase-gates/dafny/spec.dfy is proven with `dafny verify`
// and compiled with `rd-flow dafny build phase-gates --target js`. This test
// loads that compiled output and checks that rd-flow's real implementation
// computes the same answer for every input in a finite but complete space:
//
//   interpretTlc / interpretDafnyVerify / interpretDafnyBuild
//       ≡ InterpretTlc / InterpretDafnyVerify / InterpretDafnyBuild
//   evaluateGate(...).ok      ≡ GateOpen
//   enforceGate(..., force)   ≡ Enter            (refused / overridden)
//   autoAdvance(..., check)   ≡ AutoAdvance
//
// Together with the Dafny proofs this ties the proven properties (INV1–3,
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
import * as workflow from '../../src/services/workflow.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SPEC_JS = path.join(REPO, '.formal/specs/phase-gates/dafny/out/js/spec.js');

// ------------------------------------------------------------------ load the verified spec

function loadSpec() {
  const ctx = vm.createContext({ require: createRequire(SPEC_JS), console });
  vm.runInContext(`${fs.readFileSync(SPEC_JS, 'utf8')}\n;globalThis.__PG = PhaseGates; globalThis.__D = _dafny;`, ctx);
  return { PG: ctx.__PG, D: ctx.__D, BigNumber: createRequire(SPEC_JS)('bignumber.js') };
}
const { PG, D, BigNumber } = loadSpec();
const F = PG.__default;
const int = (n) => new BigNumber(n);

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
        const out = completed ? 'Model checking completed. No error has been found.\n' : 'Error: Invariant Inv is violated.\n';
        const js = interpretTlc(run(kind, code, out)).status;
        const dfy = jsStatus(F.InterpretTlc(PG.TlcRun.create_TlcRun(dKind(kind), int(code), completed)));
        assert.equal(js, dfy, `kind=${kind} exit=${code} completed=${completed}`);
        n++;
      }
    }
  }
  assert.equal(n, 4 * EXIT_CODES.length * 2);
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
let H; // H.tla[i] / H.dfy[i]: real inputs_hash of content i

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
  H = { tla: [], dfy: [] };
  for (const i of [0, 1]) {
    writeInputs(i, i);
    H.tla.push(inputsHash(root, NAME, 'tla'));
    H.dfy.push(inputsHash(root, NAME, 'dafny'));
  }
});

after(() => fs.rmSync(root, { recursive: true, force: true }));

// Record space for one check: status x {no hash, hash of A, hash of B}.
// Statuses: one per equivalence class the gate logic can distinguish —
// never-ran (pending), this check's passing verdict, another check's passing
// verdict, and two non-passing verdicts. (Interpreter tests above cover all 8.)
const GATE_STATUSES = ['pending', 'passed', 'verified', 'built', 'failed', 'skipped'];
function* records(statuses) {
  for (const status of statuses) for (const h of [null, 0, 1]) yield { status, h };
}

// Enumerate (inputs, tla record, dafny record, build record) and hand each
// world to `fn(jsManifest, dafnyState, label)`, with inputs written to disk.
function forEachWorld(fn) {
  let worlds = 0;
  for (const t of [0, 1]) {
    for (const d of [0, 1]) {
      writeInputs(t, d);
      for (const tr of records(GATE_STATUSES)) {
        for (const dr of records(GATE_STATUSES)) {
          for (const br of records(['pending', 'built', 'failed'])) {
            const jsRec = (r, hashes, extra = {}) => ({
              status: r.status, last_run: null, summary: '', inputs_hash: r.h === null ? null : hashes[r.h], ...extra,
            });
            const manifest = {
              spec: NAME,
              current_phase: 'discovery',
              checks: {
                tla: jsRec(tr, H.tla),
                dafny: jsRec(dr, H.dfy),
                dafny_build: jsRec(br, H.dfy, { target: 'js' }),
              },
              overrides: [],
            };
            const dRec = (r) => PG.CheckRecord.create_CheckRecord(dStatus(r.status),
              r.h === null ? PG.Option.create_None() : PG.Option.create_Some(int(r.h)));
            const state = PG.State.create_State(int(t), int(d), dRec(tr), dRec(dr), dRec(br),
              dPhase('discovery'), D.Seq.of());
            fn(manifest, state, `in=(${t},${d}) tla=${JSON.stringify(tr)} dafny=${JSON.stringify(dr)} build=${JSON.stringify(br)}`);
            worlds++;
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
  });
  assert.equal(worlds, 4 * 18 * 18 * 9);
  assert.equal(cases, worlds * PHASES.length);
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
      const sFrom = PG.State.create_State(s.dtor_tlaInput, s.dtor_dfyInput, s.dtor_tla, s.dtor_dafny, s.dtor_build, dPhase(from), s.dtor_overrides);
      for (const [check, target] of Object.entries(TARGET)) {
        const jsM = { ...structuredClone(m), current_phase: from };
        autoAdvance(root, NAME, jsM, target, 'next', check);
        const dfy = F.AutoAdvance(sFrom, dCheck(check), dPhase(target));
        assert.equal(jsM.current_phase, jsPhase(dfy.dtor_phase), `${from}: ${check}->${target} ${label}`);
      }
    }
  });
});
