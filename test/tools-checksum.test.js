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

const binary = () => path.join(root, '.formal', 'tools', 'bin', 'tlc');
const VERSION = () => fs.readFileSync(path.join(root, '.formal', 'tools', 'tla', 'VERSION'), 'utf8').trim();
const installed = (version, more = {}) => tools.install(root, { tool: 'tla', tlaVersion: version, tlaSha256: JAR_SHA, ...more });

test('a --force that fails leaves the installed version as it was', async () => {
  await installed('1.8.0');
  await assert.rejects(installed('1.9.0', { force: true, tlaSha256: 'a'.repeat(64) }), /checksum mismatch/);
  assert.equal(VERSION(), '1.8.0');
  assert.equal(log().tools.tla.version, '1.8.0');
  assert.ok(fs.existsSync(binary()));
  // Also when it fails while the files are being exchanged.
  const foreign = path.join(root, '.formal', 'tools', 'tla', 'tla2tools.jar');
  const l = log();
  l.tools.tla.files = l.tools.tla.files.filter((f) => !f.endsWith('.jar'));
  fs.writeFileSync(path.join(root, '.formal', 'tools', 'install-log.json'), JSON.stringify(l));
  await assert.rejects(installed('1.9.0', { force: true }), /tla2tools\.jar is in the way/);
  assert.equal(VERSION(), '1.8.0');
  assert.ok(fs.existsSync(foreign) && fs.existsSync(binary()));
  assert.deepEqual(fs.readdirSync(path.join(root, '.formal', 'tools')).sort(), ['bin', 'install-log.json', 'tla']);
});

test('--force replaces the version and keeps files that are not from rd-flow', async () => {
  await installed('1.8.0');
  const mine = path.join(root, '.formal', 'tools', 'tla', 'mine.jar');
  fs.writeFileSync(mine, 'x');
  await installed('1.9.0', { force: true });
  assert.equal(VERSION(), '1.9.0');
  assert.ok(fs.existsSync(mine));
  assert.equal(tools.uninstall(root, { tool: 'tla' }).tla.status, 'uninstalled');
  assert.ok(fs.existsSync(mine));
  assert.equal(fs.existsSync(jarPath()), false);
});

test('an install whose files are gone is not taken for one', async () => {
  await installed('1.8.0');
  assert.equal((await installed('1.8.0')).tla.status, 'already-installed');
  fs.rmSync(jarPath());
  assert.equal(tools.status(root).tla.installed, false);
  assert.match(tools.status(root).tla.problem, /1 of its files are missing/);
  assert.equal((await installed('1.8.0')).tla.status, 'installed');
  assert.equal(tools.status(root).tla.installed, true);
});

for (const [what, rewrite] of [
  ['', (f) => f],
  [', with a log from an older rd-flow', (f) => `/somewhere/else/.formal/tools/${f}`],
]) {
  test(`uninstall works after the project was moved${what}`, async () => {
    await installed('1.8.0');
    const l = log();
    l.tools.tla.files = l.tools.tla.files.map(rewrite);
    l.tools.tla.dirs = l.tools.tla.dirs.map(rewrite);
    fs.writeFileSync(path.join(root, '.formal', 'tools', 'install-log.json'), JSON.stringify(l));
    const moved = `${root}-moved`;
    fs.renameSync(root, moved);
    root = moved;
    assert.equal(tools.status(root).tla.installed, true);
    assert.equal(tools.uninstall(root).tla.status, 'uninstalled');
    assert.equal(fs.existsSync(path.join(root, '.formal', 'tools')), false);
  });
}

test('a log cannot make uninstall delete anything outside .formal/tools', async () => {
  await installed('1.8.0');
  const outside = path.join(root, 'keep.txt');
  fs.writeFileSync(outside, 'x');
  const l = log();
  l.tools.tla.files.push(outside, '../../keep.txt', '/x/.formal/tools/../../keep.txt');
  fs.writeFileSync(path.join(root, '.formal', 'tools', 'install-log.json'), JSON.stringify(l));
  tools.uninstall(root);
  assert.ok(fs.existsSync(outside));
});
