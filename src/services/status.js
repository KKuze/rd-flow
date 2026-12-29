// Spec status / manifest service.
//
// Two artefacts per spec:
//   - manifest.yaml: the *machine-readable* source of truth
//                    (schema, migration, validation: see manifest.js).
//   - status.md:     a *rendered* human-readable view.
//
// Every read-modify-write goes through updateManifest, which holds a
// per-spec file lock and replaces the file atomically, so checks running in
// parallel shells cannot drop each other's updates.

import fs from 'node:fs';
import path from 'node:path';
import { specPaths } from './paths.js';
import { ensureDir, writeFileSafe } from '../utils/fs.js';
import { withFileLock, writeFileAtomic } from '../utils/lock.js';
import { PHASE_ORDER } from '../workflow/phases.js';
import { freshness } from './integrity.js';
import { changedSinceClosed } from './mapping.js';
import { initialManifest, parseManifest, serializeManifest, validateManifest } from './manifest.js';

export const PHASES = PHASE_ORDER;
export { initialManifest };

export function readManifest(projectRoot, name) {
  const p = specPaths(projectRoot, name);
  if (!fs.existsSync(p.manifestYaml)) return null;
  return parseManifest(fs.readFileSync(p.manifestYaml, 'utf8'), path.relative(projectRoot, p.manifestYaml));
}

// Callers outside updateManifest (spec creation) write a fresh manifest
// that no one else can be touching yet.
export function writeManifest(projectRoot, name, manifest) {
  const p = specPaths(projectRoot, name);
  ensureDir(p.root);
  manifest.updated = new Date().toISOString();
  const problems = validateManifest(manifest);
  if (problems.length) {
    // A bug in rd-flow, not in the user's file: refuse to persist it.
    throw new Error(`refusing to write invalid manifest for '${name}':\n${problems.map((x) => `  - ${x}`).join('\n')}`);
  }
  writeFileAtomic(p.manifestYaml, serializeManifest(manifest));
  renderStatusMd(projectRoot, name, manifest);
  return manifest;
}

export function updateManifest(projectRoot, name, mutator) {
  const p = specPaths(projectRoot, name);
  if (!fs.existsSync(p.manifestYaml)) throw new Error(`spec '${name}' has no manifest.yaml`);
  return withFileLock(`${p.manifestYaml}.lock`, () => {
    const current = readManifest(projectRoot, name);
    const before = current.current_phase;
    mutator(current);
    if (before === 'validate' && current.current_phase !== 'validate') {
      // Reopened: `passed` describes a closed spec only. The recorded hashes
      // stay, so what changes until it is closed again still needs confirming.
      current.artifacts.validation = 'pending';
      current.checks.validation = { ...current.checks.validation, status: 'pending', summary: 'reopened: not validated since' };
    }
    return writeManifest(projectRoot, name, current);
  });
}

function renderStatusMd(projectRoot, name, m) {
  const p = specPaths(projectRoot, name);
  const lines = [];
  lines.push(`# Status: ${m.spec}`);
  lines.push('');
  lines.push(`- Current phase: **${m.current_phase}**`);
  lines.push(`- Created: ${m.created}`);
  lines.push(`- Updated: ${m.updated}`);
  lines.push('');
  lines.push('## Artifacts');
  for (const [k, v] of Object.entries(m.artifacts)) {
    lines.push(`- ${k}: ${v}`);
  }
  lines.push('');
  lines.push('## Checks');
  const fr = freshness(projectRoot, name, m);
  const labels = { tla: 'TLA+', dafny: 'Dafny', dafny_build: 'Dafny build' };
  for (const [key, label] of Object.entries(labels)) {
    const c = m.checks?.[key];
    if (!c) continue;
    const target = key === 'dafny_build' && c.target ? ` [${c.target}]` : '';
    const stale = fr[key].stale ? ' — **STALE** (inputs changed since last run)' : '';
    lines.push(`- ${label}${target}: ${c.status}` + (c.last_run ? ` (last: ${c.last_run})` : '') + stale);
    if (c.summary) lines.push(`  - ${c.summary}`);
  }
  if (m.checks?.validation) {
    lines.push(`- Validation: ${m.checks.validation.status}` + (m.checks.validation.last_run ? ` (last: ${m.checks.validation.last_run})` : ''));
    if (m.checks.validation.summary) lines.push(`  - ${m.checks.validation.summary}`);
    const changed = changedSinceClosed(projectRoot, name, m);
    if (changed.length) lines.push(`  - **Changed since the spec was closed**: ${changed.map((c) => c.file).join(', ')}`);
  }
  lines.push('');
  if (m.questions.length) {
    lines.push('## Questions');
    for (const q of m.questions) lines.push(...renderQuestion(q));
    lines.push('');
  }
  lines.push('## Blockers');
  if (!m.blockers?.length) lines.push('- (none)');
  else for (const b of m.blockers) lines.push(`- ${b}`);
  lines.push('');
  if (Array.isArray(m.overrides) && m.overrides.length) {
    lines.push('## Gate overrides');
    for (const o of m.overrides) lines.push(`- ${o}`);
    lines.push('');
  }
  lines.push('## Next action');
  lines.push(m.next_action || '(none)');
  lines.push('');
  writeFileSafe(p.statusMd, lines.join('\n'), { overwrite: true });
}

// Markdown lines for one question, for status.md and `question list`.
export function renderQuestion(q) {
  const lines = [`- **${q.id}** (${q.status}) ${indent(q.question)}`, `  - Example: ${indent(q.example)}`];
  q.options.forEach((o, i) => lines.push(`  - Option ${i + 1}${q.recommended === i + 1 ? ' (recommended)' : ''}: ${indent(o)}`));
  if (q.status === 'answered') lines.push(`  - Answer (${q.answered_by}): ${indent(q.answer)}`);
  if (q.status === 'withdrawn') lines.push(`  - Withdrawn: ${indent(q.reason)}`);
  return lines;
}

const indent = (s) => s.replace(/\n/g, '\n    ');
