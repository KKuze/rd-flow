// What a check result was made with.
//
// A pass says as much as the tools that gave it. If rd-flow's own rules change
// (a hole is closed), or TLC or Dafny is replaced, an earlier pass was never
// judged by them, so it has to be earned again. Each check therefore records
// a hash of the rd-flow sources that decide it and the versions of the tools,
// and counts only while they are the same (integrity.js).
//
// The sources are compared as they are, not by the version in package.json:
// rd-flow is also used from a checkout, where that number says nothing. A
// change that alters no verdict asks for a re-run too.
//
// Not noticed: a different Java, and tools found on PATH instead of
// `.formal/tools/`, whose version is not known here. Where a tool is not
// installed, as on a CI job that only runs `gate`, it is not compared.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { status } from './tools.js';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTRACT = fs.readdirSync(path.join(SRC, 'contract')).sort().map((f) => `contract/${f}`);
const TLA = ['contract/config.js', 'services/runner.js', 'services/tla.js'];
const DAFNY = [...CONTRACT, 'services/contract.js', 'services/dafny.js', 'services/runner.js'];

// The contract that `dafny verify` checks comes from the TLA+ model and is
// compared with TLC, so it depends on that side as well.
const MADE_WITH = {
  tla: { sources: hashSources(TLA), tools: ['tla'] },
  dafny: { sources: hashSources([...new Set([...TLA, ...DAFNY])].sort()), tools: ['tla', 'dafny'] },
  dafny_build: { sources: hashSources(DAFNY), tools: ['dafny'] },
};
const NAMES = { rd_flow: 'rd-flow', tla: 'the TLA+ tools', dafny: 'Dafny' };

// Once, when the module is loaded: this is the code that is running.
function hashSources(files) {
  const h = crypto.createHash('sha256');
  // Line ends depend on how rd-flow was checked out.
  for (const f of files) h.update(`${f}\0${fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\r\n/g, '\n')}\0`);
  return 'sha256:' + h.digest('hex');
}

// → { rd_flow, tla?, dafny? }, to be recorded as checks.<check>.tools. Take it
// before the check runs, like the hash of the inputs.
export function madeWith(projectRoot, check) {
  const { sources, tools } = MADE_WITH[check];
  const installed = status(projectRoot);
  const out = { rd_flow: sources };
  for (const t of tools) {
    const { version, sha256 } = installed[t];
    // TLA+ tools have one jar for every platform, and some versions are
    // rebuilt in place. Dafny's archive differs by platform.
    if (version) out[t] = t === 'tla' && sha256 ? `${version} (${sha256.slice(0, 12)})` : version;
  }
  return out;
}

// Why a result with this record no longer counts, or null.
export function outdatedTools(projectRoot, check, recorded) {
  if (!recorded) return 'it was made before rd-flow recorded the tools used';
  const changed = Object.entries(madeWith(projectRoot, check)).filter(([k, v]) => recorded[k] !== v).map(([k]) => NAMES[k]);
  return changed.length ? `${changed.join(' and ')} changed since it ran` : null;
}
