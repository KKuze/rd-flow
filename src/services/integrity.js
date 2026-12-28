// Verification integrity: input fingerprints, staleness, and phase gates.
//
// Every check run records a hash of the files it consumed. A check result
// only counts while those inputs are unchanged — edit `model.tla` after a
// passing TLC run and the result becomes *stale*, which closes every gate
// that depends on it.
//
// Gates are enforced on transitions that move the spec forward (scaffolds,
// `dafny build`, `advance`). Running a check is always allowed.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { specPaths } from './paths.js';
import { PHASE_ORDER } from '../workflow/phases.js';

// Which files each check consumes.
function checkInputs(p) {
  return {
    tla: [p.tla.model, p.tla.cfg],
    dafny: [p.dafny.spec],
    dafny_build: [p.dafny.spec],
  };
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

// Per-check view: recorded status plus whether its inputs have changed.
export function freshness(projectRoot, name, manifest) {
  const out = {};
  for (const check of Object.keys(PASSING)) {
    const c = manifest?.checks?.[check] || {};
    const status = c.status || 'pending';
    const recorded = c.inputs_hash || null;
    const current = inputsHash(projectRoot, name, check);
    const ran = status !== 'pending';
    out[check] = {
      status,
      passing: status === PASSING[check],
      // A run without a recorded hash (pre-integrity manifest) is treated as stale.
      stale: ran && recorded !== current,
    };
  }
  return out;
}

export function evaluateGate(projectRoot, name, phase, manifest) {
  const required = GATES[phase] || [];
  const fr = freshness(projectRoot, name, manifest);
  const unmet = [];
  for (const check of required) {
    const f = fr[check];
    if (!f.passing) unmet.push(`${check} is '${f.status}' (needs '${PASSING[check]}')`);
    else if (f.stale) unmet.push(`${check} result is stale (inputs changed since last run)`);
  }
  return { phase, ok: unmet.length === 0, required, unmet };
}

// Throws unless the gate is open or `force` is set. When forced past an
// unmet gate, the caller must record the override (see recordOverride).
export function enforceGate(projectRoot, name, phase, manifest, { force = false } = {}) {
  const gate = evaluateGate(projectRoot, name, phase, manifest);
  if (gate.ok) return { ...gate, overridden: false };
  if (!force) {
    throw new Error(
      `gate for '${phase}' not satisfied for spec '${name}':\n` +
      gate.unmet.map((u) => `  - ${u}`).join('\n') +
      `\nre-run the failing check(s), or pass --force to override (recorded in manifest.overrides)`,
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
    gate.unmet = [...gate.unmet, `${check} result is not fresh (status '${own.status}'${own.stale ? ', inputs changed while it ran' : ''})`];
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

export function recordOverride(manifest, gate) {
  if (!gate.overridden) return;
  if (!Array.isArray(manifest.overrides)) manifest.overrides = [];
  manifest.overrides.push(`${new Date().toISOString()} forced into '${gate.phase}': ${gate.unmet.join('; ')}`);
}

// Mapped code: the files mapping.md cites, as they were when the spec was
// closed (checks.validation.code_hashes, `path from project root → hash`).
export function codeHash(projectRoot, file) {
  return hashFiles([path.resolve(projectRoot, file)], projectRoot);
}

// Files that differ from (or no longer exist since) that point.
export function changedCode(projectRoot, manifest) {
  const recorded = manifest?.checks?.validation?.code_hashes || {};
  return Object.keys(recorded).filter((f) => codeHash(projectRoot, f) !== recorded[f]);
}
