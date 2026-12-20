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

// TLC in particular can be extremely chatty. Node's default spawnSync buffer
// (1 MiB) would raise ENOBUFS and lose the verdict, so we raise it.
export const MAX_BUFFER = 64 * 1024 * 1024;

export function runProcess(cmd, args, { timeoutMs, cwd } = {}) {
  const started = Date.now();
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
    maxBuffer: MAX_BUFFER,
    cwd,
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
