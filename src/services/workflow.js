// High-level workflow operations.
//
// The functions exported here are called by the CLI and exposed as MCP tools
// (src/mcp/tools.js). They each:
//   - take `projectRoot` (or implicit cwd) plus structured args
//   - return plain JSON-serialisable results
//   - never read from process.stdin or print directly (the CLI does that)

import fs from 'node:fs';
import { projectPaths } from './paths.js';
import { listSpecs, createSpec, specExists } from './spec.js';
import { readManifest, updateManifest, PHASES } from './status.js';
import { enforceGate, evaluateGate, freshness, recordOverride } from './integrity.js';
import { changedSinceClosed } from './mapping.js';

export function init(projectRoot) {
  const p = projectPaths(projectRoot);
  // Installer module materialises the files; this function reports the result.
  return { ok: fs.existsSync(p.formal), paths: p };
}

export function status(projectRoot, name) {
  if (name) return specStatus(projectRoot, name);
  return {
    specs: listSpecs(projectRoot).map((n) => {
      try {
        return { name: n, ...withoutSpec(specStatus(projectRoot, n)) };
      } catch (err) {
        // One unreadable spec must not hide the others.
        return { name: n, error: err.message };
      }
    }),
  };
}

function specStatus(projectRoot, name) {
  if (!specExists(projectRoot, name)) throw new Error(`spec '${name}' not found`);
  const manifest = readManifest(projectRoot, name);
  if (!manifest) return { spec: name, manifest, checks: null, closed: false };
  const changed = changedSinceClosed(projectRoot, name, manifest).map((c) => c.file);
  const { status: validation } = manifest.checks.validation;
  return {
    spec: name,
    manifest,
    checks: { ...freshness(projectRoot, name, manifest), validation: { status: validation, changed_since_closed: changed } },
    // `current_phase: validate` alone says it was closed once.
    closed: manifest.current_phase === 'validate' && validation === 'passed' && !changed.length
      && evaluateGate(projectRoot, name, 'validate', manifest).ok,
  };
}

function withoutSpec({ spec, ...rest }) {
  return rest;
}

export function advance(projectRoot, name, toPhase, { force = false } = {}) {
  if (!PHASES.includes(toPhase)) throw new Error(`unknown phase '${toPhase}'`);
  const manifest = readManifest(projectRoot, name);
  if (!manifest) throw new Error(`spec '${name}' not found`);
  const gate = enforceGate(projectRoot, name, toPhase, manifest, { force });
  updateManifest(projectRoot, name, (m) => {
    recordOverride(m, gate);
    m.current_phase = toPhase;
    m.next_action = `(set manually) phase advanced to ${toPhase}`;
  });
  return { phase: toPhase, gate };
}

// Read-only gate evaluation, for CI / pre-merge checks.
export function gate(projectRoot, name, phase = 'implement') {
  if (!PHASES.includes(phase)) throw new Error(`unknown phase '${phase}'`);
  const manifest = readManifest(projectRoot, name);
  if (!manifest) throw new Error(`spec '${name}' not found`);
  return { spec: name, ...evaluateGate(projectRoot, name, phase, manifest) };
}

export function specs(projectRoot) {
  return listSpecs(projectRoot);
}

export { createSpec };
