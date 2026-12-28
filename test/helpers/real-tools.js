// TLC, Dafny and TLA+'s parser as installed by `rd-flow tools install` in
// this repository. The tests under test/formal need them and fail without.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runProcess } from '../../src/services/runner.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const TOOLS = path.join(ROOT, '.formal', 'tools');
export const COUNTER = path.join(ROOT, 'test', 'fixtures', 'counter');
const LIMIT = { timeoutMs: 120_000 };

export const dafny = (args) => runProcess(path.join(TOOLS, 'bin', 'dafny'), args, LIMIT);

export function tlc(args, cwd) {
  const metadir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-tlc-'));
  try {
    return runProcess(path.join(TOOLS, 'bin', 'tlc'), ['-metadir', metadir, ...args], { ...LIMIT, cwd, env: { RD_FLOW_JAVA_TMP: metadir } });
  } finally {
    fs.rmSync(metadir, { recursive: true, force: true });
  }
}

// model.tla in `dir` → SANY's XML
export function sany(dir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-sany-'));
  const r = runProcess('java', [`-Djava.io.tmpdir=${tmp}`, '-cp', path.join(TOOLS, 'tla', 'tla2tools.jar'), 'tla2sany.xml.XMLExporter', '-o', 'model.tla'], { ...LIMIT, cwd: dir });
  fs.rmSync(tmp, { recursive: true, force: true });
  assert.equal(r.exitCode, 0, r.message || r.stdout + r.stderr);
  return r.stdout;
}
