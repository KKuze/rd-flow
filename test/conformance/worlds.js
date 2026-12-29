// Shared by the conformance tests: the compiled Dafny spec, and every manifest
// of the finite space they compare it with the JavaScript on. The three large
// comparisons have a file each, so that `node --test` runs them in parallel.

import { before, after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { inputsHash } from '../../src/services/integrity.js';
import { madeWith } from '../../src/services/provenance.js';
import { install } from '../../src/installer/install.js';
import { createSpec } from '../../src/services/spec.js';
import { specPaths } from '../../src/services/paths.js';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SPEC_JS = path.join(REPO, '.formal/specs/phase-gates/dafny/out/js/spec.js');

// ------------------------------------------------------------------ load the verified spec

export function loadSpec() {
  const ctx = vm.createContext({ require: createRequire(SPEC_JS), console });
  vm.runInContext(`${fs.readFileSync(SPEC_JS, 'utf8')}\n;globalThis.__PG = Gates; globalThis.__D = _dafny;`, ctx);
  return { PG: ctx.__PG, D: ctx.__D, BigNumber: createRequire(SPEC_JS)('bignumber.js') };
}
export const { PG, D, BigNumber } = loadSpec();
export const F = PG.__default;
export const int = (n) => new BigNumber(n);
export const str = (s) => D.Seq.UnicodeFromString(s);
export const some = (v) => PG.Option.create_Some(v);
export const none = () => PG.Option.create_None();

// JS name <-> Dafny constructor
export const STATUSES = ['pending', 'passed', 'verified', 'built', 'failed', 'error', 'timeout', 'skipped'];
export const PHASES = ['discovery', 'requirements', 'tla-model', 'tla-check', 'dafny-refine', 'dafny-prove', 'dafny-build', 'implement', 'validate'];
export const pascal = (s) => s.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('');
export const dStatus = (s) => PG.Status[`create_${pascal(s)}`]();
export const dPhase = (p) => PG.Phase[`create_${pascal(p)}`]();
export const jsStatus = (d) => STATUSES.find((s) => d[`is_${pascal(s)}`]);
export const jsPhase = (d) => PHASES.find((p) => d[`is_${pascal(p)}`]);
export const KINDS = { exited: 'Exited', missing: 'Missing', timeout: 'TimedOut', error: 'Errored' };
export const dKind = (k) => PG.RunKind[`create_${KINDS[k]}`]();
export const CHECKS = { tla: 'Tla', dafny: 'Dafny', dafny_build: 'Build' };
export const dCheck = (c) => PG.Check[`create_${CHECKS[c]}`]();

export const EXIT_CODES = [-1, 0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13, 14, 15, 75, 127, 150, 153, 255];
export const run = (kind, exitCode, stdout) => ({ kind, exitCode, stdout, stderr: '', message: 'm', durationMs: 1 });

// ------------------------------------------------------------------ gates over real files

export let root;
export const NAME = 'conf';
export const CONTENT = {
  tla: ['---- MODULE model ----\n\\* A\n====\n', '---- MODULE model ----\n\\* B\n====\n'],
  dfy: ['module M { } // A\n', 'module M { } // B\n'],
};
// H[check][i]: the real inputs_hash after a run on content i % 2 of the TLA+
// files and content i >> 1 of the Dafny files.
export let H;
export let TOOLS; // what a run here would record; its going stale is tested in integrity.test.js
export const WORLDS = [0, 1, 2, 3];
export const dfyHash = (check, i, answers = 0) => F.CurrentInput(dState(i & 1, i >> 1, [], 'discovery', 0, answers), dCheck(check));
export const dState = (t, d, recs = [], phase = 'discovery', open = 0, answers = 0) => PG.State.create_State(str(`t${t}`), str(`d${d}`),
  ...[0, 1, 2].map((i) => recs[i] ?? PG.CheckRecord.create_CheckRecord(dStatus('pending'), none())), dPhase(phase), D.Seq.of(), int(open), int(answers));

export function writeInputs(t, d) {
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
  TOOLS = Object.fromEntries(Object.keys(H).map((c) => [c, madeWith(root, c)]));
  for (const i of WORLDS) {
    writeInputs(i & 1, i >> 1);
    for (const check of Object.keys(H)) H[check].push(inputsHash(root, NAME, check));
  }
});

after(() => fs.rmSync(root, { recursive: true, force: true }));

// Record space for one check: status x {no hash, the hash of each content
// that check can tell apart}, for tla also x {0, 1 questions answered then}.
// Statuses: one per equivalence class the gate logic can distinguish —
// never-ran (pending), this check's passing verdict, another check's passing
// verdict, and two non-passing verdicts. (The interpreter tests cover all 8.)
export const GATE_STATUSES = ['pending', 'passed', 'verified', 'built', 'failed', 'skipped'];
export const DISTINCT = { tla: [0, 1], dafny: [0, 1, 2, 3], dafny_build: [0, 2] };
export function* records(check, statuses) {
  for (const status of statuses) {
    yield { status, h: null };
    for (const h of DISTINCT[check]) for (const answers of check === 'tla' ? [0, 1] : [0]) yield { status, h, answers };
  }
}

// manifest.questions, and how many of them are open or answered.
// evaluateGate gets the mixed lists; the tests that go through it get none and
// a single open one.
export const question = (status, i) => ({ id: `Q${i + 1}`, status });
export const QUESTIONS = [['answered', 'withdrawn'], ['answered', 'open', 'open']];
export const count = (qs, status) => qs.filter((q) => q === status).length;

// Enumerate (inputs, tla record, dafny record, build record) and hand each
// world to `fn(jsManifest, dafnyState, label)`, with inputs written to disk.
// `questionSets`: which lists of questions to combine each of them with.
export function forEachWorld(fn, questionSets = [[], ['open']]) {
  let worlds = 0;
  for (const t of [0, 1]) {
    for (const d of [0, 1]) {
      writeInputs(t, d);
      for (const tr of records('tla', GATE_STATUSES)) {
        for (const dr of records('dafny', GATE_STATUSES)) {
          for (const br of records('dafny_build', ['pending', 'built', 'failed'])) {
            const jsRec = (check, r, extra = {}) => ({
              status: r.status, last_run: null, summary: '', inputs_hash: r.h === null ? null : H[check][r.h], tools: TOOLS[check], ...extra,
            });
            const dRec = (check, r) => PG.CheckRecord.create_CheckRecord(dStatus(r.status), r.h === null ? none() : some(dfyHash(check, r.h, r.answers)));
            for (const qs of questionSets) {
              const manifest = {
                spec: NAME,
                current_phase: 'discovery',
                checks: {
                  tla: jsRec('tla', tr, { answers: tr.answers }),
                  dafny: jsRec('dafny', dr),
                  dafny_build: jsRec('dafny_build', br, { target: 'js' }),
                },
                questions: qs.map(question),
                overrides: [],
              };
              const state = dState(t, d, [dRec('tla', tr), dRec('dafny', dr), dRec('dafny_build', br)], 'discovery', count(qs, 'open'), count(qs, 'answered'));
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
