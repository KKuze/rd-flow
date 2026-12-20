// Cross-process advisory file lock + atomic file replacement.
//
// Used for manifest.yaml read-modify-write: checks can run in parallel
// shells (TLC in one, Dafny in another), and without a lock the second
// writer silently drops the first writer's update.
//
// The lock is held only around the read-modify-write, never while a tool
// runs, so contention is milliseconds.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SLEEP_CELL = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms) {
  Atomics.wait(SLEEP_CELL, 0, 0, ms);
}

export function withFileLock(lockPath, fn, { timeoutMs = 10_000, staleMs = 30_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, host: os.hostname(), at: Date.now() }));
      fs.closeSync(fd);
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      if (isStale(lockPath, staleMs)) {
        try { fs.rmSync(lockPath, { force: true }); } catch { /* raced; retry */ }
        continue;
      }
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
    try { fs.rmSync(lockPath, { force: true }); } catch { /* ignore */ }
  }
}

// A lock is stale if its holder is a dead process on this host, or it is
// older than `staleMs` (holder crashed on another host / pid reused).
function isStale(lockPath, staleMs) {
  const holder = readHolder(lockPath);
  if (!holder) {
    // Unreadable or half-written: judge by mtime.
    try { return Date.now() - fs.statSync(lockPath).mtimeMs > staleMs; } catch { return true; }
  }
  if (Date.now() - holder.at > staleMs) return true;
  if (holder.host === os.hostname()) {
    try { process.kill(holder.pid, 0); } catch (e) { return e.code === 'ESRCH'; }
  }
  return false;
}

function readHolder(lockPath) {
  try {
    const h = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    return Number.isInteger(h.pid) && typeof h.at === 'number' ? h : null;
  } catch {
    return null;
  }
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
