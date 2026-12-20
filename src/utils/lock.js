// Cross-process advisory file lock + atomic file replacement.
//
// Used for manifest.yaml read-modify-write: checks can run in parallel
// shells (TLC in one, Dafny in another), and without a lock the second
// writer silently drops the first writer's update.
//
// The lock is held only around the read-modify-write, never while a tool
// runs, so contention is milliseconds.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SLEEP_CELL = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms) {
  Atomics.wait(SLEEP_CELL, 0, 0, ms);
}

export function withFileLock(lockPath, fn, { timeoutMs = 10_000, staleMs = 30_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let mine;
  for (;;) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      mine = JSON.stringify({ pid: process.pid, host: os.hostname(), at: Date.now(), id: crypto.randomBytes(8).toString('hex') });
      fs.writeSync(fd, mine);
      fs.closeSync(fd);
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      const seen = readRaw(lockPath);
      if (seen === null) continue; // released meanwhile: just retry
      if (isStale(seen, lockPath, staleMs) && breakStaleLock(lockPath, seen)) continue;
      if (Date.now() > deadline) {
        throw new Error(
          `timed out waiting for ${lockPath} (${describeHolder(lockPath)}); ` +
          'delete the file if no rd-flow process is running',
        );
      }
      sleepSync(10 + Math.floor(Math.random() * 30));
    }
  }
  try {
    return fn();
  } finally {
    // Release only our own lock: if we were (wrongly) judged stale and our
    // lock was broken, the file now belongs to someone else.
    removeIfOwned(lockPath, mine);
  }
}

// A lock is stale if its holder is a dead process on this host, or it is
// older than `staleMs` (holder crashed on another host / pid reused).
// `raw` is the lock content as read once by the caller; every decision is
// made on that snapshot, never on a re-read.
function isStale(raw, lockPath, staleMs) {
  const holder = parseHolder(raw);
  if (!holder) {
    // Half-written by a holder that is still creating it: judge by mtime.
    try { return Date.now() - fs.statSync(lockPath).mtimeMs > staleMs; } catch { return false; }
  }
  if (Date.now() - holder.at > staleMs) return true;
  if (holder.host === os.hostname()) {
    try { process.kill(holder.pid, 0); } catch (e) { return e.code === 'ESRCH'; }
  }
  return false;
}

// Remove the lock only if it is still the very lock judged stale.
//
// The naive `rm lockPath` is racy: between reading the holder and removing
// the file, that holder can release (and exit — making it look dead) and a
// new process can take the lock; the rm then deletes a *live* lock and two
// writers run at once. That lost manifest updates under load (stage 2
// stress test: 34 of 40 updates survived).
//
// So: atomically rename the lock aside, then compare. If what we moved is
// not the stale lock we judged, it is a live one — put it back with link()
// (which fails rather than clobbering if yet another lock appeared).
function breakStaleLock(lockPath, judgedRaw) {
  const aside = `${lockPath}.stale.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  try {
    fs.renameSync(lockPath, aside);
  } catch {
    return false; // already gone or moved by someone else
  }
  const moved = readRaw(aside);
  if (moved === judgedRaw) {
    fs.rmSync(aside, { force: true });
    return true;
  }
  try { fs.linkSync(aside, lockPath); } catch { /* a newer lock exists; ours was released meanwhile */ }
  fs.rmSync(aside, { force: true });
  return false;
}

// Same rename-aside-then-compare as breakStaleLock, for the release path.
function removeIfOwned(lockPath, expectedRaw) {
  const aside = `${lockPath}.release.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  try { fs.renameSync(lockPath, aside); } catch { return; }
  if (readRaw(aside) !== expectedRaw) {
    try { fs.linkSync(aside, lockPath); } catch { /* ignore */ }
  }
  fs.rmSync(aside, { force: true });
}

// Residual window (documented, not closed): between renaming a live lock
// aside and linking it back, a third process could take the free path.
// Reaching it needs a holder judged stale (dead pid / >30s) whose lock was
// replaced within microseconds; the stress test does not hit it.

function readRaw(lockPath) {
  try { return fs.readFileSync(lockPath, 'utf8'); } catch { return null; }
}

function parseHolder(raw) {
  try {
    const h = JSON.parse(raw);
    return Number.isInteger(h.pid) && typeof h.at === 'number' ? h : null;
  } catch {
    return null;
  }
}

function readHolder(lockPath) {
  const raw = readRaw(lockPath);
  return raw === null ? null : parseHolder(raw);
}

function describeHolder(lockPath) {
  const h = readHolder(lockPath);
  return h ? `held by pid ${h.pid} on ${h.host} since ${new Date(h.at).toISOString()}` : 'holder unknown';
}

// Write to a sibling temp file, then rename over the target: readers never
// see a half-written file, and a crash leaves the old file intact.
export function writeFileAtomic(file, content) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmp, content);
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* ignore */ }
    throw err;
  }
}
