// Translation validation: does the translated contract describe the same
// steps as TLC does?
//
// A deterministic translator can be deterministically wrong, so its result is
// not trusted: every `dafny verify` compiles the translated Model (the same
// text, made executable) and compares it with what TLC computes from the
// original model.tla —
//
//   - every step TLC takes from a state must be allowed by the action it is
//     labelled with, and
//   - no action may allow anything else. Tried are where each action would
//     lead without its guards (a guard translated too weakly), TLC's
//     successors under other actions, copies of them with one variable changed
//     (a lost conjunct or UNCHANGED), both to values seen elsewhere and to
//     ones made up from the type, and unrelated reachable states, and
//   - for each argument an action can be given, TLC's ENABLED has to say the
//     same as the contract about whether it can happen: that decides when an
//     implementation may refuse.
//
// Same for initial states. ASSUME has to accept the constants in model.cfg and
// the invariants every state compared; that they reject others is not checked,
// because the contract only gets harder to meet if they are too weak. This is a test, not a
// proof: it covers the constants in model.cfg and the states compared. How
// many there were is part of the result.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { constantAssignments, innerModelValues } from './config.js';
import { mangle, neighbours, parseState, parseValue, toDafny } from './values.js';

// Up to EXHAUSTIVE_STATES reachable states all are compared. Beyond it a sample:
// spread over all of them in the order TLC finds them, or, where listing them
// would take too long, over random walks of WALK steps (fixed seed, so every
// run picks the same).
export const EXHAUSTIVE_STATES = 1000;
export const LISTED_STATES = 50_000;
const WALKS = 20;
const WALK = 300;
const SAMPLE_STATES = 250;
const MAX_INITIAL = 200;
const MAX_DEVIATIONS = 5;
const MAX_TRIES = 64;
// TLC otherwise picks its hash function at random, and with it the order of
// its output. Deadlocks are for `tla check` to judge.
const REPRODUCIBLE = ['-fp', '0', '-deadlock'];

// tlc(args, cwd) and dafny(args) return runProcess results; each tlc run needs
// its own -metadir from the caller.
// → { status: 'verified' | 'failed' | …, summary, details: [] }
// timeLeft() bounds the comparison itself, which runs in this process.
export function compareWithTlc({ translation, config, tlaDir, distinctStates, tlc, dafny, timeLeft = () => 600_000 }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-compare-'));
  try {
    for (const f of fs.readdirSync(tlaDir)) if (/\.(tla|cfg)$/.test(f)) fs.copyFileSync(path.join(tlaDir, f), path.join(dir, f));
    const program = compile(translation, dir, dafny);
    if (program.status) return program;
    const { rt, context } = program;

    const all = distinctStates <= EXHAUSTIVE_STATES;
    const reachable = distinctStates <= LISTED_STATES ? dumpStates(dir, tlc) : simulateStates(dir, tlc);
    if (reachable.status) return reachable;
    const sources = pick(reachable.states, all ? Infinity : SAMPLE_STATES);
    const parts = namePartsOfModel(dir, translation);
    const steps = probe(dir, tlc, config, stateDisjunction(sources), 2);
    if (steps.status) return steps;
    const enabled = probeEnabled(dir, tlc, config, parts.can, stateDisjunction(sources));
    if (enabled.status) return enabled;
    const start = probe(dir, tlc, config, parts.start, 1);
    if (start.status) return start;

    context.compare = () => check({ translation, config, rt, steps, enabled, start, others: reachable.states });
    const deviations = vm.runInContext('compare()', context, { timeout: Math.max(1, Math.floor(timeLeft())) });
    const scope = `${steps.initial.length}${all ? '' : ` of ${distinctStates}`} states and ${steps.edges.length} steps`;
    if (deviations.length) {
      return { status: 'failed', summary: `the translated contract differs from TLC: ${deviations[0]}`, details: deviations };
    }
    return { status: 'verified', summary: `contract agrees with TLC on ${scope}${all ? '' : ' (sampled)'}`, details: [] };
  } catch (err) {
    if (err.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
      return { status: 'timeout', summary: 'comparing the contract with TLC did not finish in time; smaller constants in model.cfg help', details: [] };
    }
    // Values or names the comparison cannot carry across: no verdict.
    return { status: 'error', summary: `could not compare the contract with TLC: ${err.message}`, details: [] };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const toolFailure = (what, run) => {
  if (run.kind === 'exited' && run.exitCode === 0) return null;
  const status = { missing: 'skipped', timeout: 'timeout' }[run.kind] ?? 'error';
  // TLC's own "Error:" line only says that parsing failed.
  const parse = /\*\*\* ?(?:Parse Error ?\*\*\*|Errors?: \d+)\s*([\s\S]*?)(?:\n\s*\n\s*\n|\nResidual stack|$)/.exec(run.stdout ?? '')?.[1].replace(/\s+/g, ' ').slice(0, 300);
  const why = run.message || parse || (`${run.stdout}\n${run.stderr}`.match(/^.*\bError:? .+$/m) || [`exit status ${run.exitCode}`])[0].trim();
  return { status, summary: `${what}: ${why}`, details: [] };
};

// ---------------------------------------------------------------- the contract

function compile(translation, dir, dafny) {
  fs.writeFileSync(path.join(dir, 'run.dfy'), translation.run);
  const run = dafny(['translate', 'js', '--no-verify', '--allow-warnings', '--include-runtime',
    '--optimize-erasable-datatype-wrapper:false', `--output:${path.join(dir, 'run')}`, path.join(dir, 'run.dfy')]);
  const failure = toolFailure('compiling the translated model', run);
  if (failure) return failure;
  const BigNumber = createRequire(import.meta.url)('bignumber.js');
  const context = vm.createContext({
    require: (name) => {
      if (name === 'bignumber.js') return BigNumber;
      throw new Error(`unexpected require('${name}')`);
    },
    RdFlow_undef: () => { throw new Unspecified(); },
    RdFlow_range: (a, b) => {
      // Its elements differ, which adding them one by one would check.
      const set = new context.program._dafny.Set();
      for (let i = a; i.lte(b); i = i.plus(1)) set.push(i);
      return set;
    },
  });
  vm.runInContext(`${fs.readFileSync(path.join(dir, 'run.js'), 'utf8')}\n;globalThis.program = { _dafny, TLA, Model };`, context);
  return { context, rt: { ...context.program, BigNumber } };
}

class Unspecified extends Error {
  constructor() { super('a value TLA+ leaves unspecified was needed'); }
}

// ---------------------------------------------------------------- TLC

function dumpStates(dir, tlc) {
  const run = tlc([...REPRODUCIBLE, '-dump', path.join(dir, 'states'), '-config', 'model.cfg', 'model.tla'], dir);
  const failure = toolFailure('listing states with TLC', run);
  if (failure) return failure;
  const text = fs.readFileSync(path.join(dir, 'states.dump'), 'utf8');
  return { states: distinct(text.split(/^State \d+:.*$/m).slice(1)) };
}

function simulateStates(dir, tlc) {
  const traces = path.join(dir, 'traces');
  fs.mkdirSync(traces);
  const run = tlc([...REPRODUCIBLE, '-simulate', `file=${path.join(traces, 't')},num=${WALKS}`, '-depth', String(WALK), '-seed', '1', '-config', 'model.cfg', 'model.tla'], dir);
  const failure = toolFailure('sampling states with TLC', run);
  if (failure) return failure;
  const files = fs.readdirSync(traces).sort();
  return {
    states: distinct(files.flatMap((f) => fs.readFileSync(path.join(traces, f), 'utf8')
      .replace(/^=+\s*$/m, '').split(/^STATE_\d+ ==\s*$/m).slice(1))),
  };
}

const distinct = (texts) => [...new Set(texts.map((t) => t.trim()).filter(Boolean))];

// Evenly spread, so both early and deep states are included.
function pick(items, max) {
  if (items.length <= max) return items;
  return Array.from({ length: max }, (_, i) => items[Math.floor((i * items.length) / max)]);
}

const indent = (text) => text.split('\n').map((l) => `      ${l}`).join('\n');
const stateDisjunction = (states) => states.map((s) => `  \\/ ${indent(s).trimStart()}`).join('\n');

// The specification's own text, without touching its layout (TLA+ junction
// lists depend on columns).
function sourceText(dir, loc) {
  const lines = fs.readFileSync(path.join(dir, `${loc.file}.tla`), 'utf8').split(/\r?\n/).slice(loc.line - 1, loc.endLine);
  lines[lines.length - 1] = lines[lines.length - 1].slice(0, loc.endColumn);
  lines[0] = ' '.repeat(loc.column - 1) + lines[0].slice(loc.column - 1);
  return `(\n${lines.join('\n')}\n)`;
}

// Gives the parts of the specification that the probes need a name. Each is
// defined at the end of the file it was written in, where it means the same:
// from the probe's own module, LOCAL definitions would not be visible.
//   RdFlowNext, RdFlowStart0…       the next-state action, the initial predicate
//   RdFlowAct<i>, RdFlowDom<i>_<j>  action i, and the bounds of its argument j
//                                   (both take the arguments bound before)
function namePartsOfModel(dir, translation) {
  const added = new Map(); // file → definitions
  const define = (name, loc, params = []) => {
    const visible = params.filter((p) => p.file === loc.file).map((p) => p.name);
    if (!added.has(loc.file)) added.set(loc.file, []);
    added.get(loc.file).push(`${name}${visible.length ? `(${visible.join(', ')})` : ''} ==`, sourceText(dir, loc));
    // How the probe refers to it, with its own names for the arguments.
    const args = params.flatMap((p, i) => (p.file === loc.file ? [`rdFlow${i}`] : []));
    return `${name}${args.length ? `(${args.join(', ')})` : ''}`;
  };
  define('RdFlowNext', translation.next);
  const start = translation.initial.map((loc, i) => define(`RdFlowStart${i}`, loc)).join(' /\\ ');
  const can = translation.operations.map(({ action, binds }, i) => {
    const params = [];
    const domains = binds.flatMap((b, j) => {
      const domain = define(`RdFlowDom${i}_${j}`, b.domain, params);
      params.push(...b.names.map((name) => ({ name, file: b.domain.file })));
      return b.names.map(() => domain);
    });
    const inner = `IF ENABLED ${define(`RdFlowAct${i}`, action, params)} THEN {<<${params.map((_, k) => `rdFlow${k}`).join(', ')}>>} ELSE {}`;
    return domains.reduceRight((text, domain, k) => `UNION {${text} : rdFlow${k} \\in ${domain}}`, inner);
  });
  for (const [file, text] of added) {
    const at = translation.files.get(file);
    if (!at) throw new Error(`cannot tell where ${file}.tla ends`);
    const lines = fs.readFileSync(path.join(dir, `${file}.tla`), 'utf8').split(/\r?\n/);
    const end = lines[at.endLine - 1];
    const body = end.slice(0, at.endColumn).replace(/=+$/, '');
    lines.splice(at.endLine - 1, 1, body, ...text, end.slice(body.length));
    fs.writeFileSync(path.join(dir, `${file}.tla`), lines.join('\n'));
  }
  return { start, can };
}

// Runs TLC on the original model from the given states for `depth - 1` steps
// and returns the states and labelled steps it finds.
function probe(dir, tlc, config, init, depth) {
  return runProbe(dir, tlc, config, `probe${depth}`, 'RdFlowNext', [
    'RdFlowInit ==', init,
    `RdFlowDepth == TLCGet("level") <= ${depth}`,
  ]);
}

// For each given state, the arguments with which each action can happen, as
// TLC's own ENABLED sees it: { states: Map(id → text) } with a variable
// RdFlowCan holding one set of argument tuples per operation.
function probeEnabled(dir, tlc, config, can, init) {
  return runProbe(dir, tlc, config, 'enabled', 'RdFlowNone', [
    'VARIABLE RdFlowCan',
    'RdFlowStates ==', init,
    `RdFlowInit == RdFlowStates /\\ RdFlowCan = <<${can.join(',\n  ')}>>`,
    "RdFlowNone == FALSE /\\ RdFlowCan' = RdFlowCan",
    'RdFlowDepth == TRUE',
  ]);
}

function runProbe(dir, tlc, config, name, next, text) {
  const assignments = constantAssignments(config.constants);
  const values = innerModelValues(assignments);
  fs.writeFileSync(path.join(dir, 'RdFlowProbe.tla'), [
    '---- MODULE RdFlowProbe ----',
    'EXTENDS model',
    'LOCAL INSTANCE TLC',
    ...(values.size ? [`CONSTANTS ${[...values].join(', ')}`] : []),
    ...text,
    '====', ''].join('\n'));
  fs.writeFileSync(path.join(dir, 'RdFlowProbe.cfg'), [
    'INIT RdFlowInit', `NEXT ${next}`, 'CONSTRAINT RdFlowDepth', 'CHECK_DEADLOCK FALSE',
    ...(assignments.length || values.size ? ['CONSTANTS', config.constants, ...[...values].map((v) => `${v} = ${v}`)] : []), ''].join('\n'));
  const dot = path.join(dir, `${name}.dot`);
  const run = tlc([...REPRODUCIBLE, '-dump', 'dot,actionlabels', dot, '-config', 'RdFlowProbe.cfg', 'RdFlowProbe.tla'], dir);
  return toolFailure('asking TLC for the next states', run) ?? parseDot(fs.readFileSync(dot, 'utf8'));
}

// → { states: Map(id → text), initial: [id], edges: [{ from, to, label }] },
// edges only out of initial states (the others are cut off by the depth).
export function parseDot(text) {
  const states = new Map();
  const initial = [];
  const edges = [];
  const re = /^(-?\d+)(?: -> (-?\d+))? \[label="((?:\\.|[^"\\])*)"(.*)$/gm;
  let m;
  while ((m = re.exec(text))) {
    if (m[2] !== undefined) edges.push({ from: m[1], to: m[2], label: m[3] });
    else if (!states.has(m[1])) {
      states.set(m[1], m[3].replace(/\\(.)/g, (_, ch) => (ch === 'n' ? '\n' : ch)));
      if (m[4].includes('style = filled')) initial.push(m[1]);
    }
  }
  const from = new Set(initial);
  return { states, initial, edges: edges.filter((e) => from.has(e.from)) };
}

// ---------------------------------------------------------------- comparison

// The constants' values in model.cfg, as values of the compiled Model.
function constantValues(translation, config, rt) {
  const given = new Map(constantAssignments(config.constants).map((a) => [a.name, a]));
  return translation.constants.map((c) => {
    const a = given.get(c.name);
    if (!a) throw new Error(`model.cfg gives no value for ${c.name}`);
    if (a.op === '<-') throw new Error(`${c.name} <- ${a.value}: replacing a constant by a definition is not supported`);
    try {
      return toDafny(parseValue(a.value), c.type, translation, rt);
    } catch (err) {
      throw new Error(`${c.name} = ${a.value} in model.cfg: ${err.message}`);
    }
  });
}

// What in model.cfg will stop the comparison, told without running it, or null.
export function constantProblem(translation, config) {
  // Nothing is compiled yet, so the values are thrown away.
  const nothing = new Proxy(function anything() {}, { get: () => nothing, apply: () => nothing, construct: () => nothing });
  try {
    constantValues(translation, config, { _dafny: nothing, BigNumber: nothing, TLA: nothing, Model: nothing });
  } catch (err) {
    return err.message;
  }
  // The probes declare them as constants of a module that extends the model.
  const taken = [...innerModelValues(constantAssignments(config.constants))].filter((v) => translation.names.has(v) || OWN_NAMES.test(v));
  return taken.length ? `the model value ${taken.join(', ')} in model.cfg has the name of something defined in the model or the modules it uses; give it another name` : null;
}
// What the probes themselves use: the TLC module and rd-flow's definitions.
const OWN_NAMES = /^(RdFlow\w*|rdFlow\d+|Print|PrintT|Assert|JavaTime|TLCGet|TLCSet|TLCEval|Permutations|SortSeq|RandomElement|Any|ToString)$/;

function check({ translation, config, rt, steps, enabled, start, others }) {
  const { _dafny, Model } = rt;
  const F = Model.__default;
  const { variables } = translation;
  const cache = new Map();
  const parse = (text, type) => {
    const key = `${type}:${text}`;
    if (!cache.has(key)) cache.set(key, toDafny(parseValue(text), variables[type].type, translation, rt));
    return cache.get(key);
  };
  const build = (values) => Model.State.create_State(...values);
  const read = (text) => {
    const raw = parseState(text);
    return { text, values: variables.map((v, i) => parse(raw[v.name], i)) };
  };
  const state = (text) => { const r = read(text); return { ...r, value: build(r.values) }; };

  const consts = [];
  if (translation.constants.length) {
    consts.push(Model.Constants.create_Constants(...constantValues(translation, config, rt)));
  }
  const holds = (name, ...args) => {
    const f = F[mangle(name)];
    if (typeof f !== 'function') throw new Error(`the compiled model has no '${name}'`);
    try {
      return f.call(F, ...consts, ...args);
    } catch (err) {
      if (err instanceof Unspecified) return false;
      throw err;
    }
  };

  const deviations = [];
  const report = (message) => { if (deviations.length < MAX_DEVIATIONS) deviations.push(message); };
  const flat = (s) => s.text.replace(/\s*\n\s*/g, ' ');
  if (consts.length && !holds('Assumptions')) report('Assumptions rejects the constants in model.cfg');

  const states = new Map([...steps.states].map(([id, text]) => [id, state(text)]));
  const pool = pick(others, 8).map(state);
  // Values each variable takes somewhere, to build near misses from.
  const seen = variables.map((_, i) => {
    const values = [];
    for (const s of states.values()) {
      if (values.length >= 4) break;
      if (!values.some((v) => _dafny.areEqual(v, s.values[i]))) values.push(s.values[i]);
    }
    return values;
  });
  const nearMisses = (s) => variables.flatMap((_, i) => [...seen[i].filter((v) => !_dafny.areEqual(v, s.values[i])).slice(0, 2), ...neighbours(s.values[i], variables[i].type, translation, rt)]
    .map((v) => { const values = s.values.with(i, v); return { text: `${flat(s)} with ${variables[i].name} = ${_dafny.toString(v)}`, values, value: build(values) }; }));

  // What each action would do without its guards (Try… in the run copy).
  const unguarded = (s) => translation.attempts.flatMap((name) => {
    let found;
    try { found = F[mangle(name)](...consts, s.value); } catch (err) { if (err instanceof Unspecified) return []; throw err; }
    return pick([...found.Elements], MAX_TRIES).map((value) => ({ text: _dafny.toString(value), value }));
  });

  // Which arguments TLC can take each action with, per state.
  const same = (text) => { const raw = parseState(text); return JSON.stringify(variables.map((v) => raw[v.name])); };
  const args = translation.operations.map((op) => Model[mangle(`RdFlowArgs_${op.name}`)][`create_${mangle(`RdFlowArgs_${op.name}`)}`]);
  const possible = new Map([...enabled.states.values()].map((text) => [same(text), parseValue(parseState(text).RdFlowCan).items
    .map((set, i) => set.items.map((tuple) => args[i](...translation.operations[i].params.map((p, j) => toDafny(tuple.items[j], p.type, translation, rt)))))]));
  const has = (list, v) => list.some((x) => _dafny.areEqual(x, v));
  const taken = (op, s, t) => { const set = holds(`RdFlowSteps_${op.name}`, s, t); return set ? [...set.Elements] : []; };
  const named = (op, v) => `${op.name}${op.params.length ? `(${op.params.map((p) => _dafny.toString(v[`dtor_${mangle(p.field)}`])).join(', ')})` : ''}`;

  const out = new Map(steps.initial.map((id) => [id, []]));
  for (const e of steps.edges) out.get(e.from).push(e);
  for (const [id, edges] of out) {
    const s = states.get(id);
    if (!holds('Invariant', s.value)) report(`Invariant rejects the reachable state ${flat(s)}`);
    const next = [...new Set(edges.map((e) => e.to))].map((to) => ({ ...states.get(to), labels: new Set(edges.filter((e) => e.to === to).map((e) => e.label)) }));
    const can = possible.get(same(s.text));
    if (!can) throw new Error(`TLC did not say what can happen in ${flat(s)}`);
    const really = translation.operations.map(() => []);
    const tries = [...next, ...unguarded(s), ...[s, ...next.slice(0, 3)].flatMap(nearMisses), s, ...pool];
    for (const t of tries) {
      const labels = t.labels ?? next.find((n) => _dafny.areEqual(n.value, t.value))?.labels ?? new Set();
      const allowed = translation.operations.filter((op, i) => {
        const found = taken(op, s.value, t.value);
        for (const v of found) {
          if (!has(can[i], v)) report(`${named(op, v)} from ${flat(s)} to ${flat(t)} is allowed by the contract, but TLC says it cannot happen`);
          else if (t.labels && !has(really[i], v)) really[i].push(v);
        }
        return found.length > 0;
      });
      for (const label of labels) {
        if (!allowed.some((op) => op.labels.includes(label))) report(`${label} from ${flat(s)} to ${flat(t)} is a step in TLC but not in the contract`);
      }
      for (const op of allowed) {
        if (!op.labels.some((l) => labels.has(l))) report(`${op.name} from ${flat(s)} to ${flat(t)} is allowed by the contract but not a step in TLC`);
      }
    }
    translation.operations.forEach((op, i) => can[i].filter((v) => !has(really[i], v))
      .forEach((v) => report(`${named(op, v)} can happen in ${flat(s)} according to TLC, but the contract lets it be refused`)));
  }

  const starts = start.initial.map((id) => state(start.states.get(id)));
  const isStart = (v) => starts.some((x) => _dafny.areEqual(x.value, v));
  for (const s of pick(starts, MAX_INITIAL)) if (!holds('Initial', s.value)) report(`Initial rejects TLC's initial state ${flat(s)}`);
  for (const s of [...pool, ...pick(starts, 8).flatMap(nearMisses)]) {
    if (!isStart(s.value) && holds('Initial', s.value)) report(`Initial accepts ${flat(s)}, which is not an initial state in TLC`);
  }
  return deviations;
}
