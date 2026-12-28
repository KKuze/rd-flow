// Subprocess runner shared by the TLA+ / Dafny services.
//
// Normalises every way a tool invocation can end into a single `kind`:
//
//   exited   — the process ran to completion; inspect `exitCode`
//   missing  — the binary (or the binary a wrapper execs) was not found
//   timeout  — killed after exceeding `timeoutMs`
//   error    — anything else (signal, buffer overflow, spawn failure)
//
// Callers translate `exited` into tool-specific verdicts by parsing the
// output; the other kinds are never treated as success.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

// TLC in particular can be extremely chatty. Node's default spawnSync buffer
// (1 MiB) would raise ENOBUFS and lose the verdict, so we raise it.
export const MAX_BUFFER = 64 * 1024 * 1024;

// `env` adds to the environment.
export function runProcess(cmd, args, { timeoutMs, cwd, env } = {}) {
  const started = Date.now();
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
    maxBuffer: MAX_BUFFER,
    cwd,
    ...(env && { env: { ...process.env, ...env } }),
  });
  const base = {
    exitCode: r.status,
    signal: r.signal,
    stdout: r.stdout || '',
    stderr: r.stderr || '',
    durationMs: Date.now() - started,
  };

  if (r.error) {
    const code = r.error.code;
    if (code === 'ENOENT') return { ...base, kind: 'missing', message: `${cmd} not found` };
    if (code === 'ETIMEDOUT') {
      return { ...base, kind: 'timeout', message: `timed out after ${Math.round(timeoutMs / 1000)}s` };
    }
    if (code === 'ENOBUFS') {
      return { ...base, kind: 'error', message: `output exceeded ${MAX_BUFFER / (1024 * 1024)} MiB buffer` };
    }
    return { ...base, kind: 'error', message: r.error.message };
  }
  if (r.signal) return { ...base, kind: 'error', message: `killed by signal ${r.signal}` };
  // 127 = "command not found" from the bash wrappers in .formal/tools/bin.
  if (r.status === 127) return { ...base, kind: 'missing', message: `${cmd} could not exec its target (exit 127)` };
  return { ...base, kind: 'exited', message: '' };
}

// Reports are committed alongside specs, so strip machine-specific absolute
// paths (project root, temp dirs, home dir) from captured tool output.
export function redactPaths(text, projectRoot) {
  if (!text) return text;
  const tmp = os.tmpdir();
  const pairs = [
    [projectRoot, '.'],
    [safeRealpath(projectRoot), '.'],
    [safeRealpath(tmp), '$TMPDIR'],
    [tmp, '$TMPDIR'],
    [os.homedir(), '~'],
  ].filter(([from]) => from && from.length > 1);
  // Longest first so a project inside $HOME becomes '.', not '~/...'.
  pairs.sort((a, b) => b[0].length - a[0].length);
  let out = text;
  for (const [from, to] of pairs) out = out.split(from).join(to);
  return out;
}

function safeRealpath(p) {
  try { return fs.realpathSync(p); } catch { return null; }
}
