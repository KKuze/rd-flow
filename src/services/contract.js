// The generated half of a Dafny spec: contract.dfy and model.dfy.
//
// Nobody writes a contract by hand, so none can disagree with the model: both
// files are recomputed from tla/ by src/contract/ on every scaffold and
// verify, and what was on disk is overwritten.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseConfig } from '../contract/config.js';
import { compareWithTlc, constantProblem } from '../contract/compare.js';
import { loadModule } from '../contract/sany.js';
import { sourceProblems } from '../contract/source.js';
import { translate } from '../contract/translate.js';
import { TranslationError } from '../contract/types.js';
import { ensureDir, readFile } from '../utils/fs.js';
import { writeFileAtomic } from '../utils/lock.js';
import { toModuleName } from '../utils/names.js';
import { dafnySources } from './integrity.js';
import { runProcess } from './runner.js';
import { resolveTool, tlaJar } from './tools.js';

export const GENERATED = ['model.dfy', 'contract.dfy'];

// → { translation, config } or a verdict { status, summary }
export function deriveContract(projectRoot, p, { timeoutMs } = {}) {
  const jar = tlaJar(projectRoot);
  if (!jar) return { status: 'skipped', summary: 'the contract is derived from the TLA+ model, which needs the project-local TLA+ tools — run `rd-flow tools install --tool tla`' };
  // Its own temp directory: see the tlc wrapper in tools.js.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-sany-'));
  let run;
  try {
    run = runProcess('java', [`-Djava.io.tmpdir=${tmp}`, '-cp', jar, 'tla2sany.xml.XMLExporter', '-o', path.basename(p.tla.model)], { cwd: p.tla.dir, timeoutMs });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  if (run.kind === 'missing') return { status: 'skipped', summary: 'java not found — reading the TLA+ model needs it' };
  if (run.kind === 'timeout') return { status: 'timeout', summary: `reading the TLA+ model ${run.message}` };
  if (run.kind !== 'exited' || run.exitCode !== 0) {
    const why = run.message || (run.stderr.match(/^.*\b(?:Error|Exception)\b.*$/m)?.[0] ?? '').trim();
    return { status: 'error', summary: `the TLA+ parser rejects tla/model.tla — run \`rd-flow tla check\` for details${why ? ` (${why})` : ''}` };
  }
  try {
    const config = parseConfig(readFile(p.tla.cfg));
    const translation = translate(loadModule(run.stdout), config);
    const problem = constantProblem(translation, config);
    if (problem) return { status: 'error', summary: `the contract could not be compared with TLC: ${problem}` };
    return { translation, config };
  } catch (err) {
    if (!(err instanceof TranslationError)) throw err;
    return { status: 'error', summary: `cannot derive a contract: ${err.message}` };
  }
}

// The module spec.dfy defines. Spec names may start with a digit, or fold to
// a module the generated files already have.
export function implementationModule(name) {
  const module = toModuleName(name);
  return /^\d/.test(module) || ['TLA', 'Model', 'RdFlowContract'].includes(module) ? `Spec${module}` : module;
}

export function writeContract(p, name, translation) {
  ensureDir(p.dafny.dir);
  const write = (file, text) => { if (!fs.existsSync(file) || readFile(file) !== text) writeFileAtomic(file, text); };
  write(p.dafny.model, translation.model);
  write(p.dafny.contract, translation.contract(implementationModule(name)));
}

// Problems in the files the author writes; see contract/source.js.
export function authorProblems(p) {
  const files = dafnySources(p)
    .map((abs) => ({ abs, file: path.relative(p.dafny.dir, abs).split(path.sep).join('/') }))
    .filter(({ file }) => !GENERATED.includes(file));
  return sourceProblems(files.map(({ abs, file }) => ({ file, text: readFile(abs) })), ['model.dfy']);
}

// Translation validation: see contract/compare.js.
export function compareContract(projectRoot, p, { translation, config }, { distinctStates, timeLeft, metadir }) {
  return compareWithTlc({
    translation,
    config,
    tlaDir: p.tla.dir,
    distinctStates: distinctStates ?? Infinity,
    timeLeft,
    tlc: (args, cwd) => {
      const dir = metadir();
      return runProcess(resolveTool(projectRoot, 'tlc'), ['-metadir', dir, ...args], { cwd, timeoutMs: timeLeft(), env: { RD_FLOW_JAVA_TMP: dir } });
    },
    dafny: (args) => runProcess(resolveTool(projectRoot, 'dafny'), args, { timeoutMs: timeLeft() }),
  });
}

// Operations an implementation has to provide, read back from contract.dfy.
export function contractOperations(p) {
  if (!fs.existsSync(p.dafny.contract)) return [];
  return [...readFile(p.dafny.contract).matchAll(/^ {2}method (\w+)\(/gm)].map((m) => m[1]);
}
