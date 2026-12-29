// TLA+ / Dafny environment provisioner.
//
// Design
// ------
// Everything we install lives under `.formal/tools/`. The tree is:
//
//   .formal/tools/
//     install-log.json     ← source of truth for what we created
//     tla/
//       tla2tools.jar
//       VERSION
//     dafny/
//       dafny              ← extracted from upstream zip
//       ...
//       VERSION
//     bin/
//       tlc                ← shell wrapper -> java -cp tla2tools.jar ...
//       dafny              ← shell wrapper -> dafny/dafny
//
// Properties we guarantee:
//   - Idempotent: re-running `install` with the same version is a no-op;
//                 re-running with a different version refuses unless --force.
//   - Transactional: a new version is downloaded, verified and unpacked next to
//                    the old one, which is replaced last. If anything fails the
//                    old one is still there. Files rd-flow did not install are
//                    left untouched.
//   - Self-describing: `install-log.json` is enough to fully uninstall, also
//                      after the project was moved. `uninstall` only touches
//                      paths it sees in the log, below .formal/tools.
//
// Java is a hard prerequisite for TLA+. We *probe* it but do not install
// it ourselves — installing a JVM is a platform-specific rabbit hole we
// don't want to own. Same story for `unzip`.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ensureDir } from '../utils/fs.js';
import { info, step, warn } from '../utils/log.js';

// v1.8.0 is *not* a frozen release upstream: its tla2tools.jar is replaced
// by every nightly build, so "the same version" yields different bytes over
// time. v1.7.4 (TLC 2.19, asset unchanged since 2024-08-08) is the latest
// immutable release, so it is the default and has a pinned checksum.
const DEFAULT_TLA_VERSION = '1.7.4';
const DEFAULT_DAFNY_VERSION = '4.9.1';

// SHA-256 of upstream release assets, computed when the version was pinned.
// tla 1.7.4 was cross-checked against an independently downloaded copy.
// Unpinned versions need --sha256, a GitHub-published asset digest, or an
// explicit --skip-checksum.
export const PINNED_SHA256 = {
  tla: {
    '1.7.4': { 'tla2tools.jar': '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88' },
  },
  dafny: {
    '4.9.1': {
      'dafny-4.9.1-arm64-macos-11.zip': '3209da6998c98c10e15970b85f6aa27925682c3273cd41539348ab8f7941553e',
      'dafny-4.9.1-x64-macos-11.zip': '34b9b9948b74bedb61da59b81aefa5aa62794464f3c6353f32e9db09d997a369',
      'dafny-4.9.1-x64-ubuntu-20.04.zip': '697ee703b39414b3904dc8c132e51481982f52205c1658f3374d313a284d43eb',
    },
  },
};
const REPOS = { tla: 'tlaplus/tlaplus', dafny: 'dafny-lang/dafny' };

const VALID_TOOL_SELECTORS = new Set(['all', 'tla', 'dafny']);
function assertTool(which) {
  if (!VALID_TOOL_SELECTORS.has(which)) {
    throw new Error(`unknown tool '${which}' (expected: tla | dafny | all)`);
  }
}

const TLA_URL = (v) => `https://github.com/tlaplus/tlaplus/releases/download/v${v}/tla2tools.jar`;
const DAFNY_URL = (v, plat) => `https://github.com/dafny-lang/dafny/releases/download/v${v}/dafny-${v}-${plat}.zip`;

// ------------------------------------------------------------------ paths
export function toolsDir(projectRoot) {
  return path.join(projectRoot, '.formal', 'tools');
}
export function binDir(projectRoot) {
  return path.join(toolsDir(projectRoot), 'bin');
}
function logPath(projectRoot) {
  return path.join(toolsDir(projectRoot), 'install-log.json');
}

// Used by tla.js / dafny.js to prefer the local install over PATH.
export function resolveTool(projectRoot, name) {
  const local = path.join(binDir(projectRoot), name);
  return fs.existsSync(local) ? local : name;
}

// tla2tools.jar of the local install; services/contract.js runs its parser.
export function tlaJar(projectRoot) {
  const jar = path.join(toolsDir(projectRoot), 'tla', 'tla2tools.jar');
  return fs.existsSync(jar) ? jar : null;
}

// ------------------------------------------------------------------ log
function readLog(projectRoot) {
  const p = logPath(projectRoot);
  if (!fs.existsSync(p)) return { tools: {} };
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return { tools: {} };
  }
}
function writeLog(projectRoot, log) {
  ensureDir(toolsDir(projectRoot));
  fs.writeFileSync(logPath(projectRoot), JSON.stringify(log, null, 2) + '\n');
}

// ------------------------------------------------------------------ status
export function status(projectRoot) {
  const log = readLog(projectRoot);
  const one = (entry) => {
    if (!entry) return { installed: false };
    const missing = missingFiles(projectRoot, entry).length;
    return { installed: !missing, ...entry, ...(missing && { problem: `${missing} of its files are missing; run \`rd-flow tools install\`` }) };
  };
  return { tla: one(log.tools.tla), dafny: one(log.tools.dafny) };
}

// ------------------------------------------------------------------ install
export async function install(projectRoot, opts = {}) {
  const which = opts.tool || 'all';
  assertTool(which);
  const force = !!opts.force;
  const results = {};

  if (which === 'all' || which === 'tla') {
    results.tla = await installTla(projectRoot, {
      force,
      version: opts.tlaVersion || DEFAULT_TLA_VERSION,
      checksum: { sha256: opts.tlaSha256, skip: !!opts.skipChecksum },
    });
  }
  if (which === 'all' || which === 'dafny') {
    results.dafny = await installDafny(projectRoot, {
      force,
      version: opts.dafnyVersion || DEFAULT_DAFNY_VERSION,
      platform: opts.dafnyPlatform,
      checksum: { sha256: opts.dafnySha256, skip: !!opts.skipChecksum },
    });
  }
  return results;
}

async function installTla(projectRoot, { force, version, checksum = {} }) {
  if (nothingToDo(projectRoot, 'tla', version, force)) return { status: 'already-installed', version };
  if (!hasBinary('java')) {
    throw new Error('java not found on PATH — install a JRE (e.g. `brew install openjdk`) then retry');
  }
  return replaceInstall(projectRoot, 'tla', version, async (staging) => {
    const expected = await expectedChecksum('tla', version, 'tla2tools.jar', checksum);
    info(`downloading tla2tools.jar v${version}`);
    const sha256 = await download(TLA_URL(version), path.join(staging, 'tla', 'tla2tools.jar'));
    verifyChecksum('tla2tools.jar', expected, sha256);
    fs.writeFileSync(path.join(staging, 'tla', 'VERSION'), version + '\n');
    writeWrapper(staging, 'tlc', [
      // Both TLA+ tools unpack the standard modules into Java's temp directory
      // and delete them when done, under names that every run shares.
      'exec java ${RD_FLOW_JAVA_TMP:+"-Djava.io.tmpdir=$RD_FLOW_JAVA_TMP"} -XX:+UseParallelGC -cp "$DIR/../tla/tla2tools.jar" tlc2.TLC "$@"',
    ]);
    return { sha256, checksum_source: expected.source };
  });
}

async function installDafny(projectRoot, { force, version, platform, checksum = {} }) {
  if (nothingToDo(projectRoot, 'dafny', version, force)) return { status: 'already-installed', version };
  if (!hasBinary('unzip')) {
    throw new Error('unzip not found on PATH — install it (e.g. `brew install unzip`) then retry');
  }
  if (!hasBinary('dotnet')) {
    warn('dotnet not found — recent Dafny self-contained builds ship the runtime, but some platforms require .NET 6+ at runtime');
  }
  const plat = platform || dafnyPlatformId();
  return replaceInstall(projectRoot, 'dafny', version, async (staging, scratch) => {
    const asset = `dafny-${version}-${plat}.zip`;
    const expected = await expectedChecksum('dafny', version, asset, checksum);
    info(`downloading dafny v${version} (${plat})`);
    const zip = path.join(scratch, 'dafny.zip');
    const sha256 = await download(DAFNY_URL(version, plat), zip);
    verifyChecksum(asset, expected, sha256);

    info('extracting dafny archive');
    const ex = spawnSync('unzip', ['-q', '-o', zip, 'dafny/*', '-d', staging], { encoding: 'utf8' });
    if (ex.status !== 0) {
      throw new Error(`unzip exited ${ex.status}: ${ex.stderr || ex.stdout}`);
    }
    const binary = path.join(staging, 'dafny', 'dafny');
    if (!fs.existsSync(binary)) throw new Error('dafny binary missing inside the archive; its layout is not the expected one');
    try { fs.chmodSync(binary, 0o755); } catch { /* may already be executable */ }
    fs.writeFileSync(path.join(staging, 'dafny', 'VERSION'), version + '\n');
    writeWrapper(staging, 'dafny', ['exec "$DIR/../dafny/dafny" "$@"']);
    return { sha256, checksum_source: expected.source, platform: plat };
  });
}

// Whether `version` is there already. Without --force only that version, or
// one whose files are gone, may be installed over.
function nothingToDo(projectRoot, name, version, force) {
  const entry = readLog(projectRoot).tools[name];
  if (!entry || force) return false;
  if (entry.version !== version) {
    throw new Error(`${name} already installed at version ${entry.version}; pass --force to reinstall as ${version}`);
  }
  const gone = missingFiles(projectRoot, entry).length;
  if (gone) {
    warn(`${name} ${version} was installed, but ${gone} of its files are missing; installing it again`);
    return false;
  }
  info(`${name} ${version} already installed (no change)`);
  return true;
}

// Installs in two steps. `prepare(staging, scratch)` downloads, verifies and
// lays out everything under `staging` as it will be under .formal/tools; what
// is installed stays usable meanwhile, and stays if that fails. Only then are
// the old files moved out and the new ones in, and moved back if that fails.
async function replaceInstall(projectRoot, name, version, prepare) {
  const tools = toolsDir(projectRoot);
  const newDirs = [];
  ensureDirs(tools, newDirs);
  const work = fs.mkdtempSync(path.join(tools, '.installing-'));
  const moves = []; // [from, to], in the order done
  const move = (from, to, dirs = []) => { ensureDirs(path.dirname(to), dirs); fs.renameSync(from, to); moves.push([from, to]); };
  try {
    const staging = path.join(work, 'new');
    ensureDir(path.join(staging, name));
    const details = await prepare(staging, work);

    const log = readLog(projectRoot);
    const old = log.tools[name];
    for (const f of old ? loggedPaths(projectRoot, old.files) : []) {
      if (fs.existsSync(f)) move(f, path.join(work, 'old', path.relative(tools, f)));
    }
    const files = walk(staging).filter((f) => !fs.statSync(f).isDirectory()).map((f) => path.relative(staging, f));
    for (const rel of files) {
      const to = path.join(tools, rel);
      if (fs.existsSync(to)) throw new Error(`${path.relative(projectRoot, to)} is in the way, and rd-flow has no record of installing it; remove it and retry`);
      move(path.join(staging, rel), to, newDirs);
    }
    const oldDirs = old ? loggedPaths(projectRoot, old.dirs) : [];
    const dirs = [...new Set([...oldDirs, ...newDirs])].filter((d) => !rmIfEmpty(d) && d !== tools);
    const slashes = (p) => p.split(path.sep).join('/');
    log.tools[name] = {
      installed_at: new Date().toISOString(),
      version,
      ...details,
      // Relative to .formal/tools, so that the project can be moved.
      files: files.map(slashes),
      dirs: dirs.map((d) => slashes(path.relative(tools, d))),
    };
    writeLog(projectRoot, log);
    step(`installed ${name} ${version} in ${path.relative(projectRoot, tools)}`);
    return { status: 'installed', version, bin: path.join(tools, files.find((f) => path.dirname(f) === 'bin')) };
  } catch (err) {
    for (const [from, to] of moves.reverse()) fs.renameSync(to, from);
    const kept = readLog(projectRoot).tools[name];
    warn(`${name} install failed (${err.message}); ${kept ? `version ${kept.version} stays as it was` : 'nothing was installed'}`);
    throw err;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
    for (const d of newDirs.reverse()) rmIfEmpty(d);
  }
}

function writeWrapper(staging, name, lines) {
  const file = path.join(staging, 'bin', name);
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, ['#!/usr/bin/env bash', 'set -e', 'DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"', ...lines, ''].join('\n'));
  fs.chmodSync(file, 0o755);
}

// ------------------------------------------------------------------ uninstall
export function uninstall(projectRoot, opts = {}) {
  const which = opts.tool || 'all';
  assertTool(which);
  const results = {};
  for (const name of ['tla', 'dafny']) {
    if (which !== 'all' && which !== name) continue;
    results[name] = uninstallEntry(projectRoot, name);
  }
  // Tidy: remove bin/, tools/, log if everything is gone.
  const log = readLog(projectRoot);
  const tools = toolsDir(projectRoot);
  const bin = binDir(projectRoot);
  rmIfEmpty(bin);
  if (Object.keys(log.tools).length === 0) {
    const lp = logPath(projectRoot);
    if (fs.existsSync(lp)) fs.unlinkSync(lp);
    rmIfEmpty(tools);
  }
  return results;
}

function uninstallEntry(projectRoot, name) {
  const log = readLog(projectRoot);
  const entry = log.tools[name];
  if (!entry) return { status: 'not-installed' };

  // Files first.
  const files = loggedPaths(projectRoot, entry.files);
  for (const f of files) {
    try { fs.rmSync(f, { force: true }); } catch { /* reported below */ }
  }
  // Then directories, deepest first; only remove if empty.
  for (const d of loggedPaths(projectRoot, entry.dirs).sort((a, b) => b.length - a.length)) rmIfEmpty(d);
  const left = files.filter((f) => fs.existsSync(f)).map((f) => path.relative(projectRoot, f));
  if (left.length) return { status: 'incomplete', version: entry.version, could_not_remove: left };
  delete log.tools[name];
  writeLog(projectRoot, log);
  return { status: 'uninstalled', version: entry.version };
}

// Absolute paths of what the log lists. rd-flow used to log absolute ones,
// which are wrong once the project has moved: what counts is the part below
// .formal/tools. Nothing outside of it is ever ours.
function loggedPaths(projectRoot, list = []) {
  const tools = toolsDir(projectRoot);
  return list.map((p) => {
    const parts = p.split(/[\\/]/);
    const at = parts.findLastIndex((x, i) => x === 'tools' && parts[i - 1] === '.formal');
    return path.join(tools, ...parts.slice(at + 1));
  }).filter((p) => p.startsWith(tools + path.sep));
}

const missingFiles = (projectRoot, entry) => loggedPaths(projectRoot, entry.files).filter((f) => !fs.existsSync(f));

// ------------------------------------------------------------------ helpers
// Creates `dir` and records in `created` which directories that took.
function ensureDirs(dir, created) {
  if (fs.existsSync(dir)) return;
  ensureDirs(path.dirname(dir), created);
  fs.mkdirSync(dir);
  created.push(dir);
}

function walk(d) {
  const out = [];
  for (const e of fs.readdirSync(d)) {
    const p = path.join(d, e);
    out.push(p);
    if (fs.statSync(p).isDirectory()) out.push(...walk(p));
  }
  return out;
}

// → whether it is gone.
function rmIfEmpty(d) {
  try {
    if (fs.existsSync(d) && fs.readdirSync(d).length === 0) fs.rmdirSync(d);
  } catch { /* ignore */ }
  return !fs.existsSync(d);
}

function hasBinary(name) {
  const probe = spawnSync(name, ['--version'], { encoding: 'utf8' });
  if (probe.error && probe.error.code === 'ENOENT') return false;
  return true;
}

// Suffixes are pinned to the default Dafny version (currently 4.9.1).
// Upstream changes its OS suffix on every minor release — e.g. v4.10
// keeps `-macos-11` / `-ubuntu-20.04`, but v4.11 bumped to `-macos-13`
// / `-ubuntu-22.04`. When changing DEFAULT_DAFNY_VERSION, re-check the
// release assets and update these in lockstep, or expect users to pass
// `--dafny-platform`.
function dafnyPlatformId() {
  const arch = process.arch;
  const platform = process.platform;
  if (platform === 'darwin') {
    if (arch === 'arm64') return 'arm64-macos-11';
    if (arch === 'x64') return 'x64-macos-11';
  }
  if (platform === 'linux' && arch === 'x64') return 'x64-ubuntu-20.04';
  throw new Error(`unsupported platform for Dafny binary: ${platform}/${arch} (override via --dafny-platform=...)`);
}

// Returns the SHA-256 (hex) of what was written.
async function download(url, dest) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`download failed (${res.status}) ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  ensureDir(path.dirname(dest));
  fs.writeFileSync(dest, buf);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// ------------------------------------------------------------------ checksums
// Resolve the checksum a download must match, *before* downloading.
// Precedence: --sha256 (must agree with a pin if one exists) > pinned table >
// digest GitHub publishes for the release asset > --skip-checksum > refuse.
export async function expectedChecksum(tool, version, asset, { sha256, skip } = {}) {
  const pinned = PINNED_SHA256[tool]?.[version]?.[asset] || null;
  if (sha256) {
    const user = normaliseSha(sha256);
    if (pinned && pinned !== user) {
      throw new Error(`--sha256 for ${asset} (${user}) disagrees with the pinned checksum (${pinned}); refusing`);
    }
    return { sha256: user, source: pinned ? 'pinned' : 'user' };
  }
  if (pinned) return { sha256: pinned, source: 'pinned' };
  const published = await githubAssetDigest(REPOS[tool], `v${version}`, asset);
  if (published) return { sha256: published, source: 'github-digest' };
  if (skip) {
    warn(`no checksum available for ${asset}; installing UNVERIFIED because --skip-checksum was given`);
    return { sha256: null, source: 'unverified' };
  }
  throw new Error(
    `no known checksum for ${asset} (${tool} ${version} is not pinned and GitHub publishes no digest); ` +
    'pass --sha256 <hex> to verify it, or --skip-checksum to install unverified',
  );
}

function verifyChecksum(asset, expected, actual) {
  if (expected.sha256 === null) return; // --skip-checksum
  if (expected.sha256 !== actual) {
    throw new Error(`checksum mismatch for ${asset}: expected ${expected.sha256} (${expected.source}), got ${actual}`);
  }
  step(`verified ${asset} sha256 (${expected.source})`);
}

function normaliseSha(s) {
  const hex = String(s).trim().toLowerCase().replace(/^sha256:/, '');
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error(`--sha256 must be 64 hex characters (got '${s}')`);
  return hex;
}

// GitHub attaches `digest: "sha256:<hex>"` to release assets uploaded since
// mid-2025. Older assets (incl. tla 1.7.4, dafny 4.9.1) have none — hence the
// pinned table. Any failure here just means "no digest available".
async function githubAssetDigest(repo, tag, asset) {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'rd-flow-installer' },
    });
    if (!res.ok) return null;
    const rel = await res.json();
    const d = rel.assets?.find((a) => a.name === asset)?.digest;
    return typeof d === 'string' && /^sha256:[0-9a-f]{64}$/.test(d) ? d.slice(7) : null;
  } catch {
    return null;
  }
}
