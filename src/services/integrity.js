// Verification integrity: input fingerprints, staleness, and phase gates.
//
// Every check run records a hash of the files it consumed. A check result
// only counts while those inputs are unchanged — edit `model.tla` after a
// passing TLC run and the result becomes *stale*, which closes every gate
// that depends on it. The same holds for the tools that gave the result
// (provenance.js).
//
// An open question about the requirements (questions.js) closes the same
// gates: a proof about a guessed reading is not worth having. An answer makes
// the TLA+ result stale, whatever the files say: the model was checked before
// the answer, so somebody has to look at it again.
//
// Gates are enforced on transitions that move the spec forward (scaffolds,
// `dafny build`, `advance`). Running a check is always allowed.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { specPaths } from './paths.js';
import { madeWith, outdatedTools } from './provenance.js';
import { PHASE_ORDER } from '../workflow/phases.js';

// Which files each check consumes: everything the tools could read, not a
// list of the usual suspects. model.tla may EXTEND modules next to it,
// spec.dfy may include files next to it, and the Dafny contract is derived
// from the TLA+ files, so a Dafny result depends on those too.
function checkInputs(p) {
  const tla = tlaSources(p);
  const dafny = dafnySources(p);
  return { tla, dafny: [...tla, ...dafny], dafny_build: dafny };
}

export function tlaSources(p) {
  const others = filesUnder(p.tla.dir)
    .filter((f) => /\.(tla|cfg)$/.test(f) && !/_TTrace_\d+\.tla$/.test(f) && f !== p.tla.model && f !== p.tla.cfg);
  return [p.tla.model, p.tla.cfg, ...others];
}

export function dafnySources(p) {
  const inOut = p.dafny.outDir + path.sep;
  return [p.dafny.spec, ...filesUnder(p.dafny.dir).filter((f) => f.endsWith('.dfy') && f !== p.dafny.spec && !f.startsWith(inOut))];
}

// Sorted, so a hash over them does not depend on the file system.
function filesUnder(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true }).sort().map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());
}

// Status value that counts as success for each check.
export const PASSING = {
  tla: 'passed',
  dafny: 'verified',
  dafny_build: 'built',
};

// Phase → checks that must be passing *and fresh* before entering it.
export const GATES = {
  'dafny-refine': ['tla'],
  'dafny-prove': ['tla'],
  'dafny-build': ['tla', 'dafny'],
  implement: ['tla', 'dafny'],
  validate: ['tla', 'dafny'],
};

export function hashFiles(files, baseDir) {
  const h = crypto.createHash('sha256');
  for (const f of files) {
    h.update(path.relative(baseDir, f).split(path.sep).join('/'));
    h.update('\0');
    h.update(fs.existsSync(f) ? fs.readFileSync(f) : '\0<missing>\0');
    h.update('\0');
  }
  return 'sha256:' + h.digest('hex');
}

export function inputsHash(projectRoot, name, check) {
  const p = specPaths(projectRoot, name);
  const files = checkInputs(p)[check];
  if (!files) throw new Error(`unknown check '${check}'`);
  return hashFiles(files, p.root);
}

// What every check records about where its result comes from. Take it *before*
// running, so an edit during a long check can't be credited.
export function origin(projectRoot, name, check, manifest) {
  return {
    inputs_hash: inputsHash(projectRoot, name, check),
    tools: madeWith(projectRoot, check),
    ...(check === 'tla' && { answers: answeredQuestions(manifest) }),
  };
}

// Per-check view: recorded status plus whether it still counts, and if not, why.
export function freshness(projectRoot, name, manifest) {
  const out = {};
  for (const check of Object.keys(PASSING)) {
    const c = manifest?.checks?.[check] || {};
    const status = c.status || 'pending';
    // A run without a recorded hash (pre-integrity manifest) is treated as stale.
    const inputs = c.inputs_hash === inputsHash(projectRoot, name, check) ? null : 'inputs changed since it ran';
    // Once settled a question stays so, and they are never removed: the same
    // number means the same answers.
    const answers = check !== 'tla' || (c.answers ?? 0) === answeredQuestions(manifest) ? null : 'a question was answered since it ran';
    const why = status === 'pending' ? null : inputs ?? answers ?? outdatedTools(projectRoot, check, c.tools);
    out[check] = {
      status,
      passing: status === PASSING[check],
      stale: why !== null,
      ...(why && { why }),
    };
  }
  return out;
}

// Ids of the questions still waiting for an answer.
export function openQuestions(manifest) {
  return (manifest?.questions ?? []).filter((q) => q.status === 'open').map((q) => q.id);
}

function answeredQuestions(manifest) {
  return (manifest?.questions ?? []).filter((q) => q.status === 'answered').length;
}

export function evaluateGate(projectRoot, name, phase, manifest) {
  const required = GATES[phase] || [];
  const fr = freshness(projectRoot, name, manifest);
  const unmet = [];
  for (const check of required) {
    const f = fr[check];
    if (!f.passing) unmet.push(`${check} is '${f.status}' (needs '${PASSING[check]}')`);
    else if (f.stale) unmet.push(`${check} result is stale (${f.why})`);
  }
  const open = phase in GATES ? openQuestions(manifest) : [];
  if (open.length) unmet.push(`waiting for an answer to ${open.join(', ')} (see \`rd-flow question list ${name}\`)`);
  return { phase, ok: unmet.length === 0, required, unmet };
}

// Throws unless the gate is open or `force` is set. `force` stands for the
// checks only: a question can be answered or withdrawn, but not passed by.
// When forced past an unmet gate, the caller must record the override (see recordOverride).
// `validate` is never entered this way, forced or not: being in it claims
// that validate.js found nothing left to resolve.
export function enforceGate(projectRoot, name, phase, manifest, { force = false } = {}) {
  if (phase === 'validate') {
    throw new Error(`only \`rd-flow validate ${name}\` closes a spec; it enters this phase itself once nothing is left to resolve`);
  }
  const gate = evaluateGate(projectRoot, name, phase, manifest);
  if (gate.ok) return { ...gate, overridden: false };
  const asking = phase in GATES && openQuestions(manifest).length > 0;
  if (!force || asking) {
    throw new Error(
      `gate for '${phase}' not satisfied for spec '${name}':\n` +
      gate.unmet.map((u) => `  - ${u}`).join('\n') +
      (asking
        ? '\nget the open questions answered (or withdraw them); --force does not pass them'
        : '\nre-run the failing check(s), or pass --force to override (recorded in manifest.overrides)'),
    );
  }
  return { ...gate, overridden: true };
}

// Automatic transition after a check succeeds (TLC pass, Dafny verified,
// build done). Must obey the same gate as an explicit transition — see
// .formal/specs/phase-gates (INV3 EntrySound): without this, `dafny verify`
// passing on an unchecked TLA+ model silently moved the spec to dafny-build.
// The check that just finished must itself be fresh too: `implement` does not
// gate on the optional build, so without this a build of an outdated
// spec.dfy could still advance to implement (phase-gates Dafny proof,
// finding D1). For tla/dafny the condition is already part of the gate.
// Call inside an updateManifest mutator *after* recording the new verdict.
export function autoAdvance(projectRoot, name, manifest, target, nextAction, check) {
  const gate = evaluateGate(projectRoot, name, target, manifest);
  const own = check ? freshness(projectRoot, name, manifest)[check] : null;
  // "Fresh" = passing and not stale (spec.dfy `Fresh`); merely "not stale"
  // would also accept a check that never ran (found by the conformance test).
  if (own && !(own.passing && !own.stale)) {
    gate.ok = false;
    gate.unmet = [...gate.unmet, `${check} result is not fresh (status '${own.status}'${own.stale ? `, ${own.why}` : ''})`];
  }
  // Forward only (phase-gates finding D2): re-running TLC while in
  // `implement` must not drop the spec back to `dafny-refine`.
  const forward = PHASE_ORDER.indexOf(target) > PHASE_ORDER.indexOf(manifest.current_phase);
  if (gate.ok && forward) {
    manifest.current_phase = target;
    manifest.next_action = nextAction;
  } else if (gate.ok) {
    manifest.next_action = `Check succeeded; staying in '${manifest.current_phase}' (already past '${target}').`;
  } else {
    manifest.next_action =
      `Check succeeded, but staying in '${manifest.current_phase}': gate for '${target}' is closed ` +
      `(${gate.unmet.join('; ')}).`;
  }
  return gate;
}

// For the scaffolds: they create what is missing, so running one again in a
// later phase leaves the phase alone. In particular it does not reopen a
// closed spec; `advance` goes back.
export function moveForward(manifest, phase, nextAction) {
  if (PHASE_ORDER.indexOf(phase) < PHASE_ORDER.indexOf(manifest.current_phase)) return;
  manifest.current_phase = phase;
  manifest.next_action = nextAction;
}

export function recordOverride(manifest, gate) {
  if (!gate.overridden) return;
  if (!Array.isArray(manifest.overrides)) manifest.overrides = [];
  manifest.overrides.push(`${new Date().toISOString()} forced into '${gate.phase}': ${gate.unmet.join('; ')}`);
}
