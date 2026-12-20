// Project-level configuration stored in `.formal/config.json`.
//
// The installer owns bookkeeping keys (version, paths); users own tunables
// such as `timeouts`. Re-running `rd-flow init` preserves user keys.

import fs from 'node:fs';
import { projectPaths } from './paths.js';

// Seconds. Model checking routinely takes minutes, so defaults are generous.
export const DEFAULT_TIMEOUTS = {
  tla: 600,
  dafny_verify: 300,
  dafny_build: 600,
};

export function readConfig(projectRoot) {
  const p = projectPaths(projectRoot).config;
  if (!fs.existsSync(p)) return {};
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (err) {
    throw new Error(`.formal/config.json is not valid JSON: ${err.message}`);
  }
}

// Resolve a timeout in milliseconds. Precedence: explicit override (seconds)
// > config.json > built-in default.
export function timeoutMs(projectRoot, key, overrideSeconds) {
  if (overrideSeconds !== undefined && overrideSeconds !== null) {
    return toMs(overrideSeconds, `--timeout`);
  }
  const configured = readConfig(projectRoot).timeouts?.[key];
  if (configured !== undefined) return toMs(configured, `config.timeouts.${key}`);
  return DEFAULT_TIMEOUTS[key] * 1000;
}

function toMs(seconds, label) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${label} must be a positive number of seconds (got '${seconds}')`);
  return Math.round(n * 1000);
}
