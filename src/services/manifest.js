// manifest.yaml: serialisation, schema versioning, migration, validation.
//
// Schema history
//   1  (implicit — no `schema_version` key) written by rd-flow <= PR #6 with
//      a hand-rolled YAML emitter. Checks may lack exit_code / duration_ms /
//      inputs_hash; `overrides` and the `validation` check may be absent.
//   2  adds `schema_version`, guarantees every check entry and `overrides`.
//      `checks.validation.code_hashes` and `.spec_hashes` are optional
//      (absent until a spec is closed by an rd-flow that records them), as
//      is `checks.tla.distinct_states`.
//   3  adds `questions` (questions.js). An rd-flow that does not know them
//      would open gates they close, so it must refuse the file.
//   4  adds `checks.<check>.tools`, what a result was made with
//      (provenance.js). A result from before has none and counts as stale; an
//      rd-flow that does not know the field would accept outdated results.
//      Also `checks.tla.answers`: how many questions had been answered when
//      it ran (absent: none).
//
// Reads migrate in memory; the migrated form is persisted on the next write.
// A manifest from a *newer* rd-flow is refused rather than silently
// downgraded.

import YAML from 'yaml';
import { PHASE_ORDER } from '../workflow/phases.js';

export const SCHEMA_VERSION = 4;

const CHECK_KEYS = ['tla', 'dafny', 'dafny_build', 'validation'];
const ARTIFACT_KEYS = [
  'brief', 'requirements', 'tla_model', 'tla_check', 'dafny_spec',
  'dafny_proof', 'dafny_build', 'implementation_plan', 'validation',
];
const STATUSES = new Set([
  'pending', 'passed', 'verified', 'built', 'failed', 'error', 'timeout', 'skipped', 'blocked',
]);
const QUESTION_STATUSES = ['open', 'answered', 'withdrawn'];
const HASH_RE = /^sha256:[0-9a-f]{64}$/;

export function initialManifest(name) {
  const now = new Date().toISOString();
  return {
    schema_version: SCHEMA_VERSION,
    spec: name,
    created: now,
    updated: now,
    current_phase: 'discovery',
    artifacts: Object.fromEntries(ARTIFACT_KEYS.map((k) => [k, 'pending'])),
    checks: Object.fromEntries(CHECK_KEYS.map((k) => [k, emptyCheck(k)])),
    questions: [],
    blockers: [],
    overrides: [],
    next_action: 'Fill in requirements.md, ask what it leaves open (`rd-flow question add`), then run `rd-flow tla scaffold`.',
  };
}

function emptyCheck(key) {
  const c = { status: 'pending', last_run: null, summary: '' };
  if (key === 'dafny_build') c.target = null;
  return c;
}

// text → validated, current-schema manifest. `source` is used in errors.
export function parseManifest(text, source = 'manifest.yaml') {
  let raw;
  try {
    // `core` schema: ISO timestamps stay strings, `sha256:...` stays a string.
    raw = YAML.parse(text, { schema: 'core', prettyErrors: true, uniqueKeys: true });
  } catch (err) {
    throw new Error(`${source}: invalid YAML — ${err.message}`);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${source}: expected a mapping at the top level`);
  }
  const { manifest } = migrate(raw, source);
  const problems = validateManifest(manifest);
  if (problems.length) {
    throw new Error(`${source}: schema violations:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  }
  return manifest;
}

export function serializeManifest(m) {
  // Fixed key order so diffs stay small and schema_version leads.
  const ordered = { schema_version: SCHEMA_VERSION, ...m, schema_version: SCHEMA_VERSION };
  return YAML.stringify(ordered, { lineWidth: 0, schema: 'core' });
}

export function migrate(raw, source = 'manifest.yaml') {
  const from = raw.schema_version ?? 1;
  if (!Number.isInteger(from) || from < 1) {
    throw new Error(`${source}: schema_version must be a positive integer (got ${JSON.stringify(raw.schema_version)})`);
  }
  if (from > SCHEMA_VERSION) {
    throw new Error(
      `${source}: written by a newer rd-flow (schema ${from}; this version understands up to ${SCHEMA_VERSION}). Upgrade rd-flow.`,
    );
  }
  let m = structuredClone(raw);
  if (from < 2) m = v1toV2(m);
  if (from < 3) m = v2toV3(m);
  if (from < 4) m.schema_version = 4;
  return { manifest: m, migratedFrom: from === SCHEMA_VERSION ? null : from };
}

function v1toV2(m) {
  m.artifacts = { ...Object.fromEntries(ARTIFACT_KEYS.map((k) => [k, 'pending'])), ...(m.artifacts || {}) };
  m.checks = m.checks || {};
  for (const k of CHECK_KEYS) m.checks[k] = { ...emptyCheck(k), ...(m.checks[k] || {}) };
  if (!Array.isArray(m.blockers)) m.blockers = [];
  if (!Array.isArray(m.overrides)) m.overrides = [];
  if (typeof m.next_action !== 'string') m.next_action = '';
  m.schema_version = 2;
  return m;
}

function v2toV3(m) {
  m.questions = [];
  m.schema_version = 3;
  return m;
}

// Returns a list of human-readable problems (empty when valid).
export function validateManifest(m) {
  const p = [];
  const isStr = (v) => typeof v === 'string';
  if (m.schema_version !== SCHEMA_VERSION) p.push(`schema_version must be ${SCHEMA_VERSION}`);
  if (!isStr(m.spec) || !/^[a-z0-9][a-z0-9-]*$/.test(m.spec)) p.push('spec must be a kebab-case string');
  for (const k of ['created', 'updated']) {
    if (!isStr(m[k]) || Number.isNaN(Date.parse(m[k]))) p.push(`${k} must be an ISO timestamp string`);
  }
  if (!PHASE_ORDER.includes(m.current_phase)) {
    p.push(`current_phase '${m.current_phase}' is not one of: ${PHASE_ORDER.join(', ')}`);
  }
  if (!isPlainObject(m.artifacts)) p.push('artifacts must be a mapping');
  else for (const [k, v] of Object.entries(m.artifacts)) if (!isStr(v)) p.push(`artifacts.${k} must be a string`);

  if (!isPlainObject(m.checks)) {
    p.push('checks must be a mapping');
  } else {
    for (const k of CHECK_KEYS) {
      const c = m.checks[k];
      const at = `checks.${k}`;
      if (!isPlainObject(c)) { p.push(`${at} must be a mapping`); continue; }
      if (!STATUSES.has(c.status)) p.push(`${at}.status '${c.status}' is not a known status`);
      if (c.last_run !== null && (!isStr(c.last_run) || Number.isNaN(Date.parse(c.last_run)))) {
        p.push(`${at}.last_run must be null or an ISO timestamp`);
      }
      if (c.summary !== undefined && !isStr(c.summary)) p.push(`${at}.summary must be a string`);
      if (c.inputs_hash !== undefined && c.inputs_hash !== null && !(isStr(c.inputs_hash) && HASH_RE.test(c.inputs_hash))) {
        p.push(`${at}.inputs_hash must be 'sha256:<64 hex>'`);
      }
      if (c.tools !== undefined && !(isPlainObject(c.tools) && Object.values(c.tools).every(isStr))) p.push(`${at}.tools must map names to strings`);
      for (const n of ['code_hashes', 'spec_hashes']) {
        if (c[n] !== undefined && !(isPlainObject(c[n]) && Object.values(c[n]).every((h) => isStr(h) && HASH_RE.test(h)))) {
          p.push(`${at}.${n} must map file paths to 'sha256:<64 hex>'`);
        }
      }
      for (const n of ['exit_code', 'duration_ms', 'distinct_states', 'answers']) {
        if (c[n] !== undefined && c[n] !== null && !Number.isInteger(c[n])) p.push(`${at}.${n} must be an integer or null`);
      }
    }
  }
  if (!Array.isArray(m.questions)) p.push('questions must be a list');
  else m.questions.forEach((q, i) => p.push(...questionProblems(q, i)));
  for (const k of ['blockers', 'overrides']) {
    if (!Array.isArray(m[k]) || !m[k].every(isStr)) p.push(`${k} must be a list of strings`);
  }
  if (!isStr(m.next_action)) p.push('next_action must be a string');
  return p;
}

// Strict about what decides whether a gate opens: a status with a typo must
// not count as settled, nor an answer that is not there.
function questionProblems(q, i) {
  const at = `questions[${i}]`;
  if (!isPlainObject(q)) return [`${at} must be a mapping`];
  const p = [];
  const filled = (v) => typeof v === 'string' && v.trim() !== '';
  if (q.id !== `Q${i + 1}`) p.push(`${at}.id must be 'Q${i + 1}' (questions are numbered in order and never removed)`);
  if (!QUESTION_STATUSES.includes(q.status)) p.push(`${at}.status '${q.status}' is not one of: ${QUESTION_STATUSES.join(', ')}`);
  const needed = ['question', 'example', ...(q.status === 'answered' ? ['answer', 'answered_by'] : []), ...(q.status === 'withdrawn' ? ['reason'] : [])];
  for (const k of needed) if (!filled(q[k])) p.push(`${at}.${k} must be a non-empty string`);
  if (!Array.isArray(q.options) || q.options.length < 2 || !q.options.every(filled)) p.push(`${at}.options must list at least two options`);
  return p;
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
