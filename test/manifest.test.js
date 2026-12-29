// manifest.yaml: real YAML, schema versioning/migration, validation, and
// lost-update protection under concurrent writers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseManifest, serializeManifest, initialManifest, SCHEMA_VERSION } from '../src/services/manifest.js';
import { install } from '../src/installer/install.js';
import { createSpec } from '../src/services/spec.js';
import { readManifest, updateManifest } from '../src/services/status.js';
import { specPaths } from '../src/services/paths.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const V1 = fs.readFileSync(path.join(HERE, 'fixtures', 'manifest-v1.yaml'), 'utf8');

test('v1 manifest written by the old emitter migrates to the current schema', () => {
  const m = parseManifest(V1);
  assert.equal(m.schema_version, SCHEMA_VERSION);
  assert.equal(m.current_phase, 'dafny-refine');
  // Scalars keep their types under the core schema.
  assert.equal(m.created, '2026-12-20T09:30:26.547Z');
  assert.equal(m.checks.tla.exit_code, 0);
  assert.equal(m.checks.tla.duration_ms, 12780);
  assert.match(m.checks.tla.inputs_hash, /^sha256:036082a2/);
  assert.equal(m.checks.tla.summary, 'no error found (5517184 states generated, 367416 distinct)');
  assert.deepEqual(m.overrides, []);
  assert.deepEqual(m.questions, []);
});

test('very old v1 manifest without overrides / validation gains defaults', () => {
  const old = V1
    .replace(/^overrides: \[\]\n/m, '')
    .replace(/ {2}validation:\n {4}status: pending\n {4}last_run: null\n {4}summary: ""\n/, '')
    .replace(/^ {2}validation: pending\n/m, '');
  const m = parseManifest(old);
  assert.deepEqual(m.overrides, []);
  assert.equal(m.checks.validation.status, 'pending');
  assert.equal(m.artifacts.validation, 'pending');
});

test('round trip is lossless, including strings that look like other types', () => {
  const m = initialManifest('round-trip');
  m.next_action = 'Run `x`: then "y" # not a comment';
  m.checks.tla.summary = '123';
  m.blockers = ['null', 'true', '- dash', 'a: b'];
  const back = parseManifest(serializeManifest(m));
  assert.deepEqual(back, m);
  assert.match(serializeManifest(m), /^schema_version: 4\n/);
});

test('a manifest from a newer rd-flow is refused, not downgraded', () => {
  assert.throws(() => parseManifest(`schema_version: 99\n${V1}`), /newer rd-flow \(schema 99/);
});

test('invalid YAML and schema violations name the file and the problem', () => {
  assert.throws(() => parseManifest('spec: [unclosed', 'x/manifest.yaml'), /x\/manifest\.yaml: invalid YAML/);
  assert.throws(() => parseManifest(V1.replace('current_phase: dafny-refine', 'current_phase: shipping')),
    /current_phase 'shipping' is not one of/);
  assert.throws(() => parseManifest(V1.replace('status: passed', 'status: green')),
    /checks\.tla\.status 'green' is not a known status/);
  assert.throws(() => parseManifest(V1.replace(/inputs_hash: sha256:\w+/, 'inputs_hash: md5:abc')),
    /inputs_hash must be 'sha256:<64 hex>'/);
  assert.throws(() => parseManifest(V1.replace('spec: phase-gates', 'spec: phase-gates\nspec: dup')),
    /invalid YAML/);
});

test('writing an invalid manifest is refused (rd-flow bug guard)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-manifest-'));
  const log = console.log;
  console.log = () => {};
  try {
    install(root);
    createSpec(root, 'demo');
    assert.throws(() => updateManifest(root, 'demo', (m) => { m.current_phase = 'nope'; }), /refusing to write invalid manifest/);
    assert.equal(readManifest(root, 'demo').current_phase, 'discovery');
  } finally {
    console.log = log;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('concurrent writers in separate processes do not lose updates', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-manifest-'));
  const log = console.log;
  console.log = () => {};
  try {
    install(root);
    createSpec(root, 'demo');
  } finally {
    console.log = log;
  }
  const statusUrl = new URL('../src/services/status.js', import.meta.url).href;
  // Writers that exit while others are waiting is what exposed the
  // stale-lock race (a just-released holder looks dead), so use many
  // short-lived processes.
  const WRITERS = 16;
  const EACH = 8;
  const script = `
    import { updateManifest } from ${JSON.stringify(statusUrl)};
    const [root, id, n] = process.argv.slice(1);
    for (let i = 0; i < Number(n); i++) {
      updateManifest(root, 'demo', (m) => { m.blockers.push(\`w\${id}-\${i}\`); });
    }`;
  try {
    await Promise.all(Array.from({ length: WRITERS }, (_, id) => new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', script, root, String(id), String(EACH)], { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      child.stderr.on('data', (d) => { err += d; });
      child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`writer ${id} exited ${code}: ${err}`))));
    })));
    const blockers = readManifest(root, 'demo').blockers;
    assert.equal(blockers.length, WRITERS * EACH, 'every update must survive');
    assert.equal(new Set(blockers).size, WRITERS * EACH);
    const leftovers = fs.readdirSync(specPaths(root, 'demo').root).filter((f) => f.endsWith('.lock') || f.endsWith('.tmp'));
    assert.deepEqual(leftovers, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a lock left by a dead process is reclaimed', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-manifest-'));
  const log = console.log;
  console.log = () => {};
  try {
    install(root);
    createSpec(root, 'demo');
    const lock = `${specPaths(root, 'demo').manifestYaml}.lock`;
    // PID 2^22-1 is above typical pid_max; treated as not running.
    fs.writeFileSync(lock, JSON.stringify({ pid: 4194303, host: os.hostname(), at: Date.now() }));
    updateManifest(root, 'demo', (m) => { m.blockers.push('after-stale-lock'); });
    assert.deepEqual(readManifest(root, 'demo').blockers, ['after-stale-lock']);
    assert.equal(fs.existsSync(lock), false);
  } finally {
    console.log = log;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
