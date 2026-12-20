// Checksum verification for `rd-flow tools install`. fetch is stubbed; no
// network access.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as tools from '../src/services/tools.js';

const JAR = Buffer.from('FAKE_JAR_BYTES');
const JAR_SHA = crypto.createHash('sha256').update(JAR).digest('hex');
let root;
let realFetch;
let fetched;
let apiDigest; // what the stubbed GitHub API returns for the asset, or null
let quiet;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-sum-'));
  realFetch = globalThis.fetch;
  fetched = [];
  apiDigest = null;
  globalThis.fetch = async (url) => {
    fetched.push(url);
    if (url.startsWith('https://api.github.com/')) {
      if (!apiDigest) return new Response('{"assets":[]}', { status: 200 });
      return new Response(JSON.stringify({ assets: [{ name: 'tla2tools.jar', digest: `sha256:${apiDigest}` }] }), { status: 200 });
    }
    if (url.endsWith('tla2tools.jar')) return new Response(JAR, { status: 200 });
    return new Response('no stub', { status: 500 });
  };
  quiet = [console.log, console.warn];
  console.log = () => {};
  console.warn = () => {};
});

afterEach(() => {
  globalThis.fetch = realFetch;
  [console.log, console.warn] = quiet;
  fs.rmSync(root, { recursive: true, force: true });
});

const jarPath = () => path.join(root, '.formal', 'tools', 'tla', 'tla2tools.jar');
const log = () => JSON.parse(fs.readFileSync(path.join(root, '.formal', 'tools', 'install-log.json'), 'utf8'));

test('default TLA+ version is the immutable 1.7.4 with a pinned checksum', () => {
  assert.ok(tools.PINNED_SHA256.tla['1.7.4']['tla2tools.jar']);
});

test('pinned version: tampered download is rejected and rolled back', async () => {
  await assert.rejects(tools.install(root, { tool: 'tla' }), /checksum mismatch for tla2tools\.jar: expected 936a2620.*\(pinned\), got/);
  assert.equal(fs.existsSync(jarPath()), false);
  assert.equal(fs.existsSync(path.join(root, '.formal', 'tools', 'bin', 'tlc')), false);
});

test('unpinned version without any checksum is refused before downloading', async () => {
  await assert.rejects(tools.install(root, { tool: 'tla', tlaVersion: '1.8.0' }), /no known checksum.*--sha256.*--skip-checksum/);
  assert.equal(fetched.some((u) => u.endsWith('tla2tools.jar')), false, 'asset must not be fetched');
});

test('--sha256 verifies an unpinned version and is recorded', async () => {
  const r = await tools.install(root, { tool: 'tla', tlaVersion: '1.8.0', tlaSha256: JAR_SHA });
  assert.equal(r.tla.status, 'installed');
  assert.equal(log().tools.tla.sha256, JAR_SHA);
  assert.equal(log().tools.tla.checksum_source, 'user');
});

test('--sha256 mismatch on an unpinned version fails', async () => {
  await assert.rejects(tools.install(root, { tool: 'tla', tlaVersion: '1.8.0', tlaSha256: 'a'.repeat(64) }), /checksum mismatch/);
  assert.equal(fs.existsSync(jarPath()), false);
});

test('--sha256 that contradicts a pin is refused', async () => {
  await assert.rejects(tools.install(root, { tool: 'tla', tlaSha256: JAR_SHA }), /disagrees with the pinned checksum/);
});

test('GitHub-published asset digest is used for unpinned versions', async () => {
  apiDigest = JAR_SHA;
  await tools.install(root, { tool: 'tla', tlaVersion: '1.8.0' });
  assert.equal(log().tools.tla.checksum_source, 'github-digest');
  // ...and a digest mismatch is caught.
  fs.rmSync(path.join(root, '.formal'), { recursive: true, force: true });
  apiDigest = 'b'.repeat(64);
  await assert.rejects(tools.install(root, { tool: 'tla', tlaVersion: '1.8.0' }), /checksum mismatch.*github-digest/);
});

test('--skip-checksum installs unverified, and says so in the log', async () => {
  await tools.install(root, { tool: 'tla', tlaVersion: '1.8.0', skipChecksum: true });
  assert.equal(log().tools.tla.checksum_source, 'unverified');
  assert.equal(log().tools.tla.sha256, JAR_SHA);
});
