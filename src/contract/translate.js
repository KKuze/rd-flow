// TLA+ → Dafny: derives a spec's contract from its TLA+ model.
//
// Input is SANY's tree (sany.js) plus the .cfg; output is Dafny text that is a
// function of those inputs only. Each TLA+ operator maps to one Dafny form, an
// action stays a relation between the state before (`pre`) and after (`post`),
// and nothing is solved, simplified or approximated on the way. Whatever has
// no rule below raises TranslationError with its position in the .tla file.
//
//   model.dfy     module TLA    TLA+ operators Dafny has no exact match for
//                 module Model  State, Constants, every definition in use,
//                               Assumptions / Invariant / Initial
//   contract.dfy  module RdFlowContract  one method per action, with the
//                               contract the implementation has to meet:
//                               take a step of the action, or refuse exactly
//                               when it has none
//
// Where TLA+ leaves a value unspecified (`f[x]` outside DOMAIN f, CASE with no
// matching arm) the Dafny value is TLA.Undef: some value about which nothing
// can be proved but that it has the type inferred for it.

import { TranslationError, inferTypes, isOther, prune, show, unchangedParts } from './types.js';

const RESERVED = new Set(`abstract allocated allows as assert assume bool break by calc case char class
codatatype colemma const constructor continue copredicate datatype decreases else ensures exists expect
export extends false forall fp32 fp64 fresh function ghost if imap import in include inductive int invariant
is iset iterator label least lemma map match method modifies modify module multiset multiset nameonly nat new
newtype null object object? old older on opened opaque ORDINAL predicate print provides reads real refines
replaceable replaces hide requires return returns reveal reveals seq set static string then this this trait true twostate
type unchanged var while witness yield yields array bv8 bv16 bv32 bv64 Keys Values Items
TLA Model State Constants Assumptions Invariant Initial ModelValue consts pre post next outcome`.split(/\s+/));

const PRELUDE = `// TLA+ operators without an exact Dafny counterpart.
module TLA {
  // A value TLC names but does not interpret (None = None in the .cfg).
  datatype ModelValue = ModelValue(name: string)

  // What an operation answers: the state after it, or that it cannot happen.
  datatype Outcome<S> = Done(state: S) | Refused

  // The value TLA+ leaves unspecified: it exists, and that is all.
@UNDEF@

  // f[x]
  @ghost@function At<K, V@NONEMPTY@>(f: map<K, V>, x: K): V { if x in f then f[x] else Undef("f[x]", (f, x)) }
  @ghost@function SeqAt<V@NONEMPTY@>(q: seq<V>, i: int): V { if 1 <= i <= |q| then q[i - 1] else Undef("f[x]", (q, i)) }
  // [f EXCEPT ![x] = v]: unchanged when x is outside DOMAIN f
  @ghost@function Put<K, V>(f: map<K, V>, x: K, v: V): map<K, V> { if x in f then f[x := v] else f }
  @ghost@function SeqPut<V>(q: seq<V>, i: int, v: V): seq<V> { if 1 <= i <= |q| then q[i - 1 := v] else q }
  // f @@ g: f wins where both are defined
  @ghost@function Merge<K, V>(f: map<K, V>, g: map<K, V>): map<K, V> { g + f }
  // a..b
@RANGE@
  // Every set with a Dafny value is finite; whether an unspecified one is, TLA+
  // does not say, and evaluating it keeps TLC's error in the executable copy
  @ghost@predicate IsFinite<V>(s: set<V>) { |s| >= 0 }
  // a \\div b, a % b: only a positive divisor is specified
  @ghost@function Div(a: int, b: int): int { if b > 0 then a / b else Undef("div", (a, b)) }
  @ghost@function Mod(a: int, b: int): int { if b > 0 then a % b else Undef("%", (a, b)) }
  @ghost@function Head<V@NONEMPTY@>(q: seq<V>): V { if |q| > 0 then q[0] else Undef("Head", q) }
  @ghost@function Tail<V@NONEMPTY@>(q: seq<V>): seq<V> { if |q| > 0 then q[1..] else Undef("Tail", q) }
  @ghost@function SubSeq<V>(q: seq<V>, m: int, n: int): seq<V> {
    if m > n then [] else if 1 <= m && n <= |q| then q[m - 1..n] else Undef("SubSeq", (q, m, n))
  }
@PICK@
}
`;
// What differs between the text that is proved about and the executable copy
// compare.js runs against TLC. There, touching an unspecified value is an
// error, exactly as it is in TLC, and CASE takes the first arm, as TLC does.
const GHOST = {
  UNDEF: `  // It depends on what was asked for, so nothing makes two of them equal.
  ghost function Undef<A, V(00)>(what: string, args: A): V {
    var some: V :| true;
    assert (some, what, args).1 == what && (some, what, args).2 == args;
    var r: (V, string, A) :| r.1 == what && r.2 == args;
    r.0
  }`,
  PICK: `  // CASE when not exactly one arm applies: TLA+ takes the value of one of those
  // that do, and does not say which
  ghost function Pick<V(00)>(q: seq<V>): V {
    if |q| == 0 then Undef("CASE", q) else assert q[0] in q; var v :| v in q; v
  }`,
  RANGE: `  ghost function Range(a: int, b: int): set<int>
    ensures forall i :: i in Range(a, b) <==> a <= i <= b
    decreases b - a
  { if a > b then {} else {a} + Range(a + 1, b) }`,
};
const RUN = {
  UNDEF: '  function {:extern "RdFlow", "undef"} Undef<A, V>(what: string, args: A): V',
  PICK: '  function Pick<V>(q: seq<V>): V { if |q| == 0 then Undef("CASE", q) else q[0] }',
  RANGE: '  function {:extern "RdFlow", "range"} Range(a: int, b: int): set<int>',
};

const prelude = (run) => PRELUDE
  .replace(/@(UNDEF|PICK|RANGE)@/g, (_, part) => (run ? RUN : GHOST)[part])
  .replaceAll('@ghost@', run ? '' : 'ghost ')
  .replaceAll('@NONEMPTY@', run ? '' : '(00)');

// → { model, contract(implModule), skeleton(implModule), run, operations, types, … }
export function translate(module, config) {
  const parts = specification(module, config);
  const named = (names, what) => names.map((name) => {
    const def = module.defs.get(name);
    if (!def) throw new TranslationError(`${what} ${name} named in model.cfg is not defined in the model`, null);
    if (def.params.length) throw new TranslationError(`${what} ${name} takes arguments`, def.loc);
    return { k: 'ref', kind: 'def', name, def, args: [], loc: def.loc };
  });
  const invariants = named(config.invariants, 'invariant');
  if (!module.variables.length) throw new TranslationError('the model declares no VARIABLES', null);
  const operations = findOperations(parts.next);
  const types = inferTypes(module, [...module.assumes, ...parts.init, parts.next, ...invariants]);

  const e = new Emitter(module, types);
  const list = (nodes, env) => (nodes.length ? nodes.map((n) => e.bool(n, env)).join(' && ') : 'true');
  const pre = { cur: 'pre' };
  const assumptions = list(module.assumes, {});
  const invariant = list(invariants, pre);
  const initial = list(parts.init, { cur: 'post' });
  const ops = operations.map((op) => e.operation(op));

  const hasConsts = module.constants.length > 0;
  const body = (ghost) => [
    ...e.recordDecls(),
    ...(hasConsts ? [`  datatype Constants = Constants(${module.constants.map((c) => `${e.field(c.name)}: ${e.type(types.constants[c.name], c.loc)}`).join(', ')})`] : []),
    `  datatype State = State(${module.variables.map((v) => `${e.field(v.name)}: ${e.type(types.variables[v.name], v.loc)}`).join(', ')})`,
    '',
    ...(hasConsts ? ['  // ASSUME', `  ${ghost}predicate Assumptions(consts: Constants) { ${assumptions} }`] : []),
    `  // ${config.invariants.length ? `INVARIANT ${config.invariants.join(', ')}` : 'no INVARIANT in model.cfg'}`,
    `  ${ghost}predicate Invariant(${hasConsts ? 'consts: Constants, ' : ''}pre: State) { ${invariant} }`,
    `  // initial states`,
    `  ${ghost}predicate Initial(${hasConsts ? 'consts: Constants, ' : ''}post: State) { ${initial} }`,
    '',
    ...e.functions.map((f) => `  // ${f.source}\n  ${ghost}${f.text}`),
  ].join('\n');

  const c = hasConsts ? 'consts, ' : '';
  const header = '// Generated by rd-flow from tla/model.tla and tla/model.cfg. Do not edit:\n// `rd-flow dafny verify` rewrites it, and a change here is lost.\n';
  const fairness = parts.temporal.length ? `//\n// Not carried over: ${parts.temporal.join(', ')} (liveness stays with TLC).\n` : '';
  const model = `${header}${fairness}\n${prelude(false)}\nmodule Model {\n  import TLA\n\n${body('ghost ')}\n}\n`;
  // RdFlowSteps_<op>: the arguments with which this is a step, for compare.js.
  const steps = ops.map((o) => {
    const args = `RdFlowArgs_${o.name}`;
    const call = o.call('pre', 'post', o.params.map((p) => p.name));
    const fields = o.params.map((p) => `${p.name}: ${p.type('')}`).join(', ');
    const all = o.params.length
      ? `set ${fields} | ${[...o.params.map((p) => p.domain('pre')), call].join(' && ')} :: ${args}(${o.params.map((p) => p.name).join(', ')})`
      : `if ${call} then {${args}()} else {}`;
    return `  datatype ${args} = ${args}(${fields})\n  function RdFlowSteps_${o.name}(${hasConsts ? 'consts: Constants, ' : ''}pre: State, post: State): set<${args}> { ${all} }`;
  });
  const attempts = operations.flatMap((op, i) => e.attempts(op).map((text, j) => ({ name: `Try${j}_${ops[i].name}`, text })));
  const tries = attempts.map((t) => `  function ${t.name}(${hasConsts ? 'consts: Constants, ' : ''}pre: State): set<State> { ${t.text} }`);
  const run = `${prelude(true)}\nmodule Model {\n  import TLA\n\n${body('')}\n${[...steps, ...tries].join('\n')}\n}\n`;

  const signature = (o, m, stateIn, stateOut) => `(${[hasConsts && `consts: ${m}Constants`, stateIn && `${stateIn}: ${m}State`, ...o.params.map((p) => `${p.name}: ${p.type(m)}`)].filter(Boolean).join(', ')}) returns (${stateOut === 'post' ? `post: ${m}State` : `outcome: TLA.Outcome<${m}State>`})`;
  const clauses = (o, m) => [
    ...(hasConsts ? [`requires ${m}Assumptions(consts)`] : []),
    `requires ${m}Invariant(${c}pre)`,
    `ensures outcome.Done? ==> ${[...o.params.map((p) => p.domain('pre', m)), o.call('pre', 'outcome.state', o.params.map((p) => p.name), m)].join(' && ')}`,
    `ensures outcome.Refused? ==> !(${[...o.params.map((p) => p.domain('pre', m)), `exists next: ${m}State :: ${o.call('pre', 'next', o.params.map((p) => p.name), m)}`].join(' && ')})`,
  ];
  const initClauses = (m) => [
    ...(hasConsts ? [`requires ${m}Assumptions(consts)`] : []),
    `requires exists next: ${m}State :: ${m}Initial(${c}next)`,
    `ensures ${m}Initial(${c}post)`,
  ];
  const method = (name, sig, cl, code, note) => `${note ? `  // ${note}\n` : ''}  method ${name}${sig}\n${cl.map((x) => `    ${x}`).join('\n')}\n  {${code}}\n`;
  const every = [{ name: 'Start', params: [], init: true }, ...ops];
  const contractFor = (impl) => `${header}//
// What spec.dfy has to provide, checked from the outside: each method below
// states the contract and does nothing but call module ${impl}.

include "model.dfy"
include "spec.dfy"

module RdFlowContract {
  import Model
  import TLA
  import ${impl}

${every.map((o) => method(o.name, signature(o, 'Model.', o.init ? null : 'pre', o.init ? 'post' : 'outcome'), o.init ? initClauses('Model.') : clauses(o, 'Model.'),
    `\n    ${o.init ? 'post' : 'outcome'} := ${impl}.${o.name}(${[hasConsts && 'consts', !o.init && 'pre', ...o.params.map((p) => p.name)].filter(Boolean).join(', ')});\n  `, o.init ? 'a state the model may start in' : o.source)).join('\n')}}
`;
  const skeletonFor = (impl) => quiet(impl).replaceAll(` ${QUIET}`, '');
  const quiet = (impl) => `// Implementation of the contract in contract.dfy.
//
// This file is yours: fill in the bodies, add types, lemmas and helpers. The
// contract is not: it comes from tla/model.tla, and \`rd-flow dafny verify\`
// checks these methods against it. The clauses below repeat it so that errors
// show up here; weakening them does not weaken the contract.
//
// Return TLA.Done(state) for a step the model allows. Return TLA.Refused when,
// and only when, it allows none with these arguments.

include "model.dfy"

module ${impl} {
  import opened Model
  import TLA

${every.map((o) => method(o.name, signature(o, '', o.init ? null : 'pre', o.init ? 'post' : 'outcome'), o.init ? initClauses('') : clauses(o, 'Model.'), '\n    // TODO\n  ', o.init ? 'a state the model may start in' : o.source)).join('\n')}}
`;
  return {
    model,
    run,
    contract: contractFor,
    skeleton: skeletonFor,
    // With the places in the .tla files that say what they are, for compare.js.
    operations: ops.map(({ name, labels, params }, i) => ({
      name,
      labels,
      params: params.map((p) => ({ field: p.name, type: p.inferred })),
      action: operations[i].node.loc,
      binds: operations[i].binds.map((b) => ({ names: b.names.map((p) => p.name), domain: b.domain.loc })),
    })),
    attempts: attempts.map((t) => t.name),
    variables: module.variables.map((v) => ({ name: v.name, field: e.field(v.name), type: types.variables[v.name] })),
    constants: module.constants.map((v) => ({ name: v.name, field: e.field(v.name), type: types.constants[v.name] })),
    record: (t) => e.recordOf(t),
    initial: parts.init.map((n) => n.loc),
    next: parts.next.loc,
    files: module.files,
    names: module.names,
  };
}

// ---------------------------------------------------------------- Spec

const isBuiltin = (n, ...names) => n.k === 'ref' && n.kind === 'builtin' && names.includes(n.name);
const conjuncts = (n) => (isBuiltin(n, '$ConjList', '\\land') ? n.args.flatMap(conjuncts) : [n]);

// SPECIFICATION Init /\ [][Next]_vars /\ fairness, or INIT + NEXT.
function specification(module, config) {
  const get = (name, what) => {
    const def = module.defs.get(name);
    if (!def) throw new TranslationError(`${what} ${name} named in model.cfg is not defined in the model`, null);
    return def;
  };
  if (!config.specification) {
    if (!config.init || !config.next) throw new TranslationError('model.cfg needs SPECIFICATION, or both INIT and NEXT', null);
    const ref = (name, what) => ({ k: 'ref', kind: 'def', name, def: get(name, what), args: [], loc: get(name, what).loc });
    return { init: [ref(config.init, 'INIT')], next: ref(config.next, 'NEXT'), temporal: [] };
  }
  const def = get(config.specification, 'SPECIFICATION');
  const out = { init: [], next: null, temporal: [] };
  // Every conjunct is either carried over or known to be fairness. Anything
  // else restricts which steps are allowed, and TLC does not enforce it.
  const take = (part) => {
    if (isBuiltin(part, '[]') && isBuiltin(part.args[0], '$SquareAct')) {
      if (out.next) throw new TranslationError('more than one [][…] in the specification is outside the supported subset', part.loc);
      [out.next] = part.args[0].args;
    } else if (!isTemporal(part)) out.init.push(part);
    else if (isFairness(part)) out.temporal.push(isBuiltin(part, '$WF', '$SF') ? part.name.slice(1) : part.kind === 'def' ? part.name : 'a temporal formula');
    else if (part.kind === 'def' && !part.args.length) conjuncts(part.def.body).forEach(take);
    else throw new TranslationError('this part of the specification is neither [][Next]_vars nor fairness: it may restrict the steps, and TLC does not enforce it. State it in Next, or check it as an INVARIANT or PROPERTY', part.loc);
  };
  conjuncts(def.body).forEach(take);
  if (!out.next || !out.init.length) throw new TranslationError(`${config.specification} must have the form Init /\\ [][Next]_vars`, def.loc);
  return out;
}

function isTemporal(n) {
  if (n.k === 'let') return isTemporal(n.body) || n.defs.some((d) => isTemporal(d.body));
  if (n.k !== 'ref') return false;
  if (isBuiltin(n, '[]', '<>', '~>', '$WF', '$SF', '$TemporalExists', '$TemporalForall')) return true;
  return n.args.some(isTemporal) || (n.kind === 'def' && !!n.def.body && isTemporal(n.def.body));
}

// WF and SF, however combined. They forbid no single step, so leaving them out
// loses nothing a contract could state. Other temporal formulas may:
// `P ~> FALSE` says that P never holds.
function isFairness(n) {
  if (n.k === 'let') return isFairness(n.body);
  if (isBuiltin(n, '$WF', '$SF')) return true;
  if (isBuiltin(n, '$ConjList', '\\land', '$DisjList', '\\lor', '$BoundedForall', '$BoundedExists')) return n.args.every(isFairness);
  return n.k === 'ref' && n.kind === 'def' && !!n.def.body && isFairness(n.def.body);
}

// Splits Next into the operations an implementation provides, following the
// disjunctions, \E and definitions TLC follows when it names actions.
//
//   Next == \E x \in S : Deposit(x) \/ Close   →  Deposit(x) for x in S; Close
//
// A definition is looked through only if all it does is choose between other
// named actions. A variable bound outside the action becomes a parameter: the
// caller picks it, so the implementation must handle every value. A choice
// inside the action stays the implementation's.
function findOperations(next) {
  const leaves = [];
  const strip = (n, binds, labels) => {
    if (isBuiltin(n, '$DisjList', '\\lor')) return n.args.forEach((a) => strip(a, binds, labels));
    if (isBuiltin(n, '$BoundedExists')) return strip(n.args[0], [...binds, ...n.binds], labels);
    if (n.k === 'ref' && n.kind === 'def' && n.def.body) {
      const path = [...labels, n.name];
      // Next itself is always split, even when a disjunct has no name.
      const split = n === next ? isBuiltin(n.def.body, '$DisjList', '\\lor', '$BoundedExists') : choosesOnly(n.def.body);
      if (!n.args.length && split) return strip(n.def.body, binds, path);
      leaves.push({ node: n, name: n.name, binds, labels: [...path, ...innerNames(n.def.body)] });
      return undefined;
    }
    leaves.push({ node: n, name: `${labels[labels.length - 1] ?? 'Next'}Step`, binds, labels: [...labels, 'RdFlowNext', ...innerNames(n)], inline: true });
    return undefined;
  };
  strip(next, [], []);
  const used = new Map();
  for (const leaf of leaves) {
    const n = (used.get(leaf.name) ?? 0) + 1;
    used.set(leaf.name, n);
    if (n > 1) leaf.name = `${leaf.name}${n}`;
  }
  return leaves;
}

function choosesOnly(n) {
  if (isBuiltin(n, '$DisjList', '\\lor')) return n.args.every(choosesOnly);
  if (isBuiltin(n, '$BoundedExists')) return choosesOnly(n.args[0]);
  return n.k === 'ref' && n.kind === 'def' && !!n.def.body;
}

function innerNames(n) {
  if (isBuiltin(n, '$DisjList', '\\lor', '$BoundedExists')) return n.args.flatMap(innerNames);
  return n.k === 'ref' && n.kind === 'def' && n.def.body ? [n.name, ...innerNames(n.def.body)] : [];
}

// ---------------------------------------------------------------- expressions

const MAX_BRANCHES = 32;
// Dafny warns when it finds no trigger for a quantifier, and a warning fails
// the run. That is about proof speed, and nobody can edit these.
const QUIET = '{:nowarn}';

class Emitter {
  constructor(module, types) {
    this.module = module;
    this.types = types;
    this.depth = 0; // of enclosing binder() names
    this.functions = []; // emitted definitions, callees first
    this.emitted = new Map(); // def → { name, uses, captured }
    this.records = new Map(); // structural key → { name, fields }
    this.byName = new Set(); // uids of definitions' parameters; a quantifier's are values
    this.names = new Map(); // namespace → Map(TLA+ name → Dafny name)
    // Names a bound variable must not take over: the model's own top level.
    this.topLevel = new Set([...module.defs.keys(), ...module.variables.map((v) => v.name), ...module.constants.map((v) => v.name)]);
  }

  // Injective per namespace: two TLA+ names never share a Dafny name there.
  // Namespaces: 'def' (functions of Model), 'local', 'field', 'operation'.
  dafnyName(name, space, key = name) {
    if (!this.names.has(space)) this.names.set(space, new Map());
    const map = this.names.get(space);
    if (!map.has(key)) {
      const taken = new Set(map.values());
      let out = name.replace(/^_+/, 'u_').replace(/[^A-Za-z0-9_]/g, '_');
      while (RESERVED.has(out) || taken.has(out) || (space === 'operation' && out === 'Start') || (space === 'local' && out !== name && this.topLevel.has(out))) out += '_';
      map.set(key, out);
    }
    return map.get(key);
  }

  field(name) { return this.dafnyName(name, 'field'); }

  // TLA+ has no shadowing, so equal names are always in separate scopes.
  local(p) { return this.renamed?.get(p.uid) ?? this.dafnyName(p.name, 'local'); }

  // A bound variable the translation itself introduces; `$` keeps its key
  // apart from every TLA+ identifier, the depth apart from enclosing ones.
  binder(base) {
    this.depth += 1;
    return this.dafnyName(`${base}${this.depth}`, 'local', `$${base}${this.depth}`);
  }

  type(type, loc, m = '') {
    const x = prune(type);
    switch (x.t) {
      case 'int': return 'int';
      case 'bool': return 'bool';
      case 'str': return 'string';
      case 'mv': return 'TLA.ModelValue';
      case 'set': return `set<${this.type(x.of, loc, m)}>`;
      case 'seq': return `seq<${this.type(x.of, loc, m)}>`;
      case 'fun': return `map<${this.type(x.key, loc, m)}, ${this.type(x.val, loc, m)}>`;
      case 'rec': return m + this.recordName(x, loc);
      default: throw new TranslationError('cannot tell the type of this from how it is used; state it in an invariant such as TypeOK', loc);
    }
  }

  recordName(type, loc) { return this.recordOf(type, loc).name; }

  recordOf(type, loc) {
    const x = prune(type);
    const names = Object.keys(x.fields).sort();
    const key = names.map((n) => `${n}:${this.type(x.fields[n], loc)}`).join(',');
    if (!this.records.has(key)) {
      const fields = names.map((n) => ({ name: n, field: this.field(n), type: this.type(x.fields[n], loc) }));
      this.records.set(key, { name: this.dafnyName(`Record_${names.join('_')}`, 'def', `record ${key}`), fields });
    }
    return this.records.get(key);
  }

  recordDecls() {
    return [...this.records.values()].map((r) => `  datatype ${r.name} = ${r.name}(${r.fields.map((f) => `${f.field}: ${f.type}`).join(', ')})`);
  }

  typeOf(n) { return this.types.typeOf(n); }

  // Which of consts / pre / post, and which enclosing locals, a definition
  // needs. `primed` marks the scope of a prime, `out.primed` collects the
  // parameters of definitions found there: f' for a parameter f means the next
  // value of whatever is passed, which the argument's value does not tell.
  uses(n, primed = false, out = { pre: false, post: false, free: new Map(), bound: new Set(), primed: new Map() }) {
    if (n.k === 'let') return this.uses(n.body, primed, out);
    if (n.k !== 'ref') return out;
    if (isBuiltin(n, "'")) {
      if (primed) throw new TranslationError('nested primes', n.loc);
      return this.uses(n.args[0], true, out);
    }
    if (isBuiltin(n, 'UNCHANGED')) {
      unchangedParts(n.args[0]).forEach((x) => { this.uses(x, false, out); this.uses(x, true, out); });
      return out;
    }
    if (n.kind === 'var') out[primed ? 'post' : 'pre'] = true;
    if (n.kind === 'param' && !out.bound.has(n.uid)) {
      out.free.set(n.uid, n);
      if (primed && this.byName.has(n.uid)) out.primed.set(n.uid, n);
    }
    for (const b of n.binds ?? []) {
      this.uses(b.domain, primed, out);
      b.names.forEach((p) => out.bound.add(p.uid));
    }
    if (n.kind === 'def' && n.def.body) {
      const d = this.define(n.def);
      if (primed && d.uses.post) throw new TranslationError(`${n.name}' primes an action`, n.loc);
      if (d.uses.pre) out[primed ? 'post' : 'pre'] = true;
      if (d.uses.post) out.post = true;
      for (const p of d.captured) {
        if (!out.bound.has(p.uid)) out.free.set(p.uid, p);
        if (this.byName.has(p.uid) && (primed || d.uses.primed.has(p.uid))) out.primed.set(p.uid, p);
      }
      n.def.params.forEach((p, i) => d.uses.primed.has(p.uid) && this.rigid(n.args[i], p, n, out));
    }
    n.args.forEach((a) => this.uses(a, primed, out));
    return out;
  }

  // An argument for a parameter that the definition primes: only a value that
  // no step changes is the same before and after.
  rigid(arg, p, call, out) {
    const { pre, post, free } = this.uses(arg);
    if (pre || post) throw new TranslationError(`${call.name} primes its parameter ${p.name}, and what is passed here changes with the state; write the primed expression out instead`, arg.loc);
    for (const q of free.values()) if (this.byName.has(q.uid)) out.primed.set(q.uid, q);
  }

  // One TLA+ definition → one Dafny function. A LET definition is lifted to
  // the top with the variables it refers to as extra parameters, which keeps
  // it evaluated only where it is used, as in TLA+.
  define(def) {
    if (this.emitted.has(def)) return this.emitted.get(def);
    nameLets(def.body, def.owner ?? def.name);
    if (!def.operation) def.params.forEach((p) => this.byName.add(p.uid));
    const uses = this.uses(def.body);
    def.params.forEach((p) => uses.free.delete(p.uid));
    const captured = [...uses.free.values()];
    const info = { name: this.dafnyName(def.owner ? `${def.owner}_${def.name}` : def.name, 'def', def.uid), uses, captured };
    this.emitted.set(def, info);
    const result = this.types.results.get(def);
    const params = [
      ...this.stateParams(uses),
      ...[...def.params, ...captured].map((p) => `${this.local(p)}: ${this.type(this.types.params.get(p.uid) ?? unusedParam(p, def), def.loc)}`),
    ];
    const isBool = prune(result).t === 'bool';
    // Sets such as Nat or [S -> T] have no finite Dafny value; `x \in Def`
    // expands their definition instead (see member()).
    if (prune(result).t === 'set' && this.isInfinite(def.body)) {
      info.inline = def;
      return info;
    }
    const env = { cur: 'pre', next: 'post' };
    const { depth } = this; // of the text this definition was met in
    this.depth = 0;
    const text = this.expr(def.body, env);
    this.depth = depth;
    this.functions.push({
      source: `${def.name}${def.params.length ? `(${def.params.map((p) => p.name).join(', ')})` : ''} — ${def.loc.file}.tla:${def.loc.line}`,
      text: `${isBool ? 'predicate' : 'function'} ${info.name}(${params.join(', ')})${isBool ? '' : `: ${this.type(result, def.loc)}`} {\n    ${text}\n  }`,
    });
    return info;
  }

  stateParams(uses) {
    return [
      ...(this.module.constants.length ? ['consts: Constants'] : []),
      ...(uses.pre ? ['pre: State'] : []),
      ...(uses.post ? ['post: State'] : []),
    ];
  }

  call(info, env, args, loc, m = '') {
    const { pre, post } = info.uses;
    if ((pre && !env.cur) || (post && !env.next)) throw new TranslationError('state is used where only constants are available', loc);
    return `${m}${info.name}(${[
      ...(this.module.constants.length ? ['consts'] : []),
      ...(pre ? [env.cur] : []),
      ...(post ? [env.next] : []),
      ...args,
      ...info.captured.map((p) => this.local(p)),
    ].join(', ')})`;
  }

  operation(op) {
    const { node } = op;
    const params = op.binds.flatMap((b) => b.names.map((p) => ({ ...p, bind: b })));
    // The action itself, as a definition over its parameters.
    const def = {
      uid: `operation ${op.name}`,
      operation: true, // its parameters come from \\E: values, not expressions
      name: node.kind === 'def' && !op.inline && isPlainCall(node, params) ? null : op.name,
      params: params.map((p) => p),
      body: node,
      loc: node.loc,
    };
    let info;
    if (def.name === null) info = this.define(node.def);
    else {
      this.types.results.set(def, { t: 'bool' });
      info = this.define(def);
    }
    if (!info.uses.post) throw new TranslationError(`action ${op.name} does not say what the next state is`, node.loc);
    const domains = params.map((p) => ({ p, text: null }));
    for (const d of domains) {
      const { bind } = d.p;
      d.text = (cur, m = '') => this.qualified(m, () => this.member(this.local(d.p), bind.domain, { cur }));
      d.text('pre'); // now, so that the definitions it uses are part of Model
    }
    return {
      name: this.dafnyName(op.name, 'operation'),
      labels: [...new Set(op.labels)],
      source: `${op.name}${params.length ? `(${params.map((p) => p.name).join(', ')})` : ''}`,
      params: domains.map((d) => ({
        name: this.local(d.p),
        inferred: this.types.params.get(d.p.uid),
        type: (m) => this.type(this.types.params.get(d.p.uid), node.loc, m),
        domain: d.text,
      })),
      call: (cur, next, args, m = '') => {
        const byUid = new Map(params.map((p, i) => [p.uid, args[i]]));
        const order = def.name === null ? node.args.map((a) => byUid.get(a.uid)) : args;
        return this.call(info, { cur, next }, order, node.loc, m);
      },
    };
  }

  // Where the action would lead if none of its guards were there: one set of
  // states per combination of its branches. compare.js uses them as steps the
  // contract must reject unless TLC takes them; they are not part of the
  // contract, so a combination left out here only makes that search smaller.
  attempts(op) {
    const { variables } = this.module;
    this.renamed = new Map();
    const env = { cur: 'pre' };
    const product = (parts) => parts.reduce((all, part) => all.flatMap((a) => part.map((b) => ({
      binds: [...a.binds, ...b.binds], next: new Map([...a.next, ...b.next]),
    }))).slice(0, MAX_BRANCHES), [{ binds: [], next: new Map() }]);
    const bind = (p, loc) => {
      const name = this.binder('t');
      this.renamed.set(p.uid, name);
      return { name, text: `${name}: ${this.type(this.types.params.get(p.uid) ?? unusedParam(p, op), loc)}` };
    };
    const assign = (target, text) => [{ binds: [], next: new Map([[target.name, text]]) }];
    const primed = (n) => isBuiltin(n, "'") && n.args[0].kind === 'var';
    const range = (binds) => binds.flatMap((b) => {
      const domain = this.expr(b.domain, env);
      return b.names.map((p) => { const { name, text } = bind(p, b.domain.loc); return { text, range: `${name} in ${domain}` }; });
    });
    const nothing = [{ binds: [], next: new Map() }];
    const walk = (n) => {
      if (n.k === 'let') return walk(n.body);
      if (n.k !== 'ref' || !this.uses(n).post) return nothing;
      if (isBuiltin(n, '$ConjList', '\\land')) return product(n.args.map(walk));
      if (isBuiltin(n, '$DisjList', '\\lor')) return n.args.flatMap(walk);
      if (isBuiltin(n, '$IfThenElse')) return n.args.slice(1).flatMap(walk);
      if (isBuiltin(n, '$BoundedExists')) return product([[{ binds: range(n.binds), next: new Map() }], walk(n.args[0])]);
      if (isBuiltin(n, 'UNCHANGED')) return product(unchangedParts(n.args[0]).map((p) => (p.kind === 'var' ? assign(p, this.expr(p, env)) : nothing)));
      if (isBuiltin(n, '=') && primed(n.args[0]) && !this.uses(n.args[1]).post) return assign(n.args[0].args[0], this.expr(n.args[1], env));
      if (isBuiltin(n, '\\in') && primed(n.args[0]) && !this.uses(n.args[1]).post && !this.isInfinite(n.args[1])) {
        const target = n.args[0].args[0];
        const name = this.binder('t');
        const type = this.type(this.types.variables[target.name], n.loc);
        return [{ binds: [{ text: `${name}: ${type}`, range: `${name} in ${this.expr(n.args[1], env)}` }], next: new Map([[target.name, name]]) }];
      }
      if (n.kind === 'def' && n.def.body) {
        const args = n.args.map((a) => this.expr(a, env));
        const binds = n.def.params.map((p, i) => { const { name, text } = bind(p, n.loc); return { text, range: `${name} == ${args[i]}` }; });
        return product([[{ binds, next: new Map() }], walk(n.def.body)]);
      }
      return nothing;
    };
    try {
      return product([[{ binds: range(op.binds), next: new Map() }], walk(op.node)]).filter((b) => b.next.size).map((b) => {
        const state = `State(${variables.map((v) => b.next.get(v.name) ?? `pre.${this.field(v.name)}`).join(', ')})`;
        return b.binds.length ? `set ${b.binds.map((x) => x.text).join(', ')} | ${b.binds.map((x) => x.range).join(' && ')} :: ${state}` : `{${state}}`;
      });
    } finally { this.renamed = null; }
  }

  // Emits with every reference to a Model name prefixed (for contract.dfy).
  qualified(prefix, f) {
    const saved = this.prefix;
    this.prefix = prefix;
    try { return f(); } finally { this.prefix = saved; }
  }

  bool(n, env) { return this.expr(n, env); }

  bindText(binds, env) {
    const names = binds.flatMap((b) => b.names.map((p) => `${this.local(p)}: ${this.type(this.types.params.get(p.uid), b.domain.loc, this.prefix ?? '')}`)).join(', ');
    const range = binds.flatMap((b) => {
      if (this.isInfinite(b.domain)) throw new TranslationError('ranging over an infinite set (Nat, Seq(S), [S -> T], SUBSET S, …) is outside the supported subset', b.domain.loc);
      const domain = this.expr(b.domain, env);
      return b.names.map((p) => `${this.local(p)} in ${domain}`);
    }).join(' && ');
    return { names: `${names} ${QUIET}`, range };
  }

  expr(n, env) {
    if (n.k === 'num') return n.value;
    if (n.k === 'str') return dafnyString(n.value, n.loc);
    if (n.k === 'at') return env.at;
    if (n.k === 'let') return this.expr(n.body, env); // LET definitions are lifted, see define()
    if (n.k !== 'ref') throw new TranslationError(`${n.what} is outside the supported subset`, n.loc);
    if (n.kind === 'const') return `consts.${this.field(n.name)}`;
    if (n.kind === 'param') return this.local(n);
    if (n.kind === 'var') {
      if (!env.cur) throw new TranslationError(`variable ${n.name} is used where only constants are available`, n.loc);
      return `${env.cur}.${this.field(n.name)}`;
    }
    if (n.kind === 'def' && !n.def.standard) {
      const info = this.define(n.def);
      if (info.inline) return this.infinite(n);
      return this.call(info, env, n.args.map((a) => this.expr(a, env)), n.loc, this.prefix ?? '');
    }
    return this.builtin(n, env);
  }

  infinite(n) {
    throw new TranslationError('an infinite set is supported only on the right of \\in or \\subseteq', n.loc);
  }

  builtin(n, env) {
    const [a, b, c] = n.args;
    const x = (m) => this.expr(m, env);
    const join = (op, unit) => (n.args.length ? `(${n.args.map(x).join(` ${op} `)})` : unit);
    switch (n.name) {
      case 'TRUE': return 'true';
      case 'FALSE': return 'false';
      case '$ConjList': case '\\land': return join('&&', 'true');
      case '$DisjList': case '\\lor': return join('||', 'false');
      case '\\lnot': return `!(${x(a)})`;
      case '=>': return `(${x(a)} ==> ${x(b)})`;
      case '\\equiv': return `(${x(a)} <==> ${x(b)})`;
      case '=': return this.equal(x(a), x(b), n);
      case '/=': return `!${this.equal(x(a), x(b), n)}`;
      case "'": {
        if (!env.next) throw new TranslationError('a primed variable is used outside an action', n.loc);
        return this.expr(a, { ...env, cur: env.next, next: null });
      }
      case 'UNCHANGED':
        if (!env.next) throw new TranslationError('UNCHANGED is used outside an action', n.loc);
        return `(${unchangedParts(a).map((p) => `${this.expr(p, { ...env, cur: env.next, next: null })} == ${x(p)}`).join(' && ')})`;
      case '$BoundedForall': case '$BoundedExists': {
        const forall = n.name === '$BoundedForall';
        // Over {a, b} it is a conjunction or disjunction. Dafny has nothing to
        // instantiate such a quantifier with, so it is written as one.
        const listed = n.binds.filter((b) => isBuiltin(b.domain, '$SetEnumerate'));
        const rest = n.binds.filter((b) => !listed.includes(b));
        const body = listed.flatMap((b) => b.names.map((p) => ({ p, b }))).reduceRight((text, { p, b }) => {
          const type = this.type(this.types.params.get(p.uid), b.domain.loc, this.prefix ?? '');
          const each = b.domain.args.map((e) => `(var ${this.local(p)}: ${type} := ${x(e)}; ${text})`);
          return each.length ? `(${each.join(forall ? ' && ' : ' || ')})` : String(forall);
        }, x(a));
        if (!rest.length) return body;
        const { names, range } = this.bindText(rest, env);
        return `(${forall ? 'forall' : 'exists'} ${names} :: ${range} ${forall ? '==>' : '&&'} ${body})`;
      }
      case '$IfThenElse': return `(if ${x(a)} then ${x(b)} else ${x(c)})`;
      case '$Case': {
        const other = n.args.find((arm) => isOther(arm.args[0]));
        const arms = n.args.filter((arm) => arm !== other).map((arm) => ({ guard: x(arm.args[0]), value: x(arm.args[1]) }));
        const none = (list) => list.map((arm) => ` && !${arm.guard}`).join('');
        const type = this.type(this.typeOf(n), n.loc, this.prefix ?? '');
        const all = `TLA.Pick<${type}>(${arms.map((arm) => `(if ${arm.guard} then [${arm.value}] else [])`).join(' + ')})`;
        const last = other ? `if ${none(arms).slice(4)} then ${x(other.args[1])} else ${all}` : all;
        // At most one arm can apply, so their order cannot matter.
        if (exclusive(n.args.filter((arm) => arm !== other).map((arm) => arm.args[0]), x)) {
          return `(${arms.map((arm) => `if ${arm.guard} then ${arm.value} else `).join('')}${other ? x(other.args[1]) : `TLA.Pick<${type}>([])`})`;
        }
        return `(${arms.map((arm) => `if ${arm.guard}${none(arms.filter((o) => o !== arm))} then ${arm.value} else `).join('')}${last})`;
      }
      case '\\in': return this.member(x(a), b, env);
      case '\\notin': return `!(${this.member(x(a), b, env)})`;
      case '\\subseteq': return this.subset(x(a), b, env, this.typeOf(a), n.loc);
      case '\\union': return `(${x(a)} + ${x(b)})`;
      case '\\intersect': return `(${x(a)} * ${x(b)})`;
      case '\\': return `(${x(a)} - ${x(b)})`;
      case '$SetEnumerate': return n.args.length ? `{${n.args.map(x).join(', ')}}` : '{}';
      case '$Tuple': return n.args.length ? `[${n.args.map(x).join(', ')}]` : '[]';
      case '$SubsetOf': {
        const { names, range } = this.bindText(n.binds, env);
        return `(set ${names} | ${range} && ${x(a)})`;
      }
      case '$SetOfAll': {
        const { names, range } = this.bindText(n.binds, env);
        return `(set ${names} | ${range} :: ${x(a)})`;
      }
      case '$FcnConstructor': {
        const { names, range } = this.bindText(n.binds, env);
        return `(map ${names} | ${range} :: ${x(a)})`;
      }
      case '$FcnApply': case '$RcdSelect': return this.select(x(a), this.typeOf(a), b, env, n.loc);
      case 'DOMAIN': return prune(this.typeOf(a)).t === 'seq' ? `TLA.Range(1, |${x(a)}|)` : `${x(a)}.Keys`;
      case '$Except': {
        let whole = x(a);
        for (const pair of n.args.slice(1)) whole = this.update(whole, this.typeOf(a), pair.args[0].args, pair.args[1], env, pair.loc);
        return whole;
      }
      case '$RcdConstructor': {
        const fields = n.args.map((p) => `${this.field(p.args[0].value)} := ${x(p.args[1])}`);
        return `${this.prefix ?? ''}${this.recordName(this.typeOf(n), n.loc)}(${fields.join(', ')})`;
      }
      case '+': case '-': case '*': case '<': case '>': return `(${x(a)} ${n.name} ${x(b)})`;
      case '\\leq': return `(${x(a)} <= ${x(b)})`;
      case '\\geq': return `(${x(a)} >= ${x(b)})`;
      case '-.': return `(-${x(a)})`;
      case '\\div': return `TLA.Div(${x(a)}, ${x(b)})`;
      case '%': return `TLA.Mod(${x(a)}, ${x(b)})`;
      case '..': return `TLA.Range(${x(a)}, ${x(b)})`;
      case 'Cardinality': case 'Len': return `|${x(a)}|`;
      case 'IsFiniteSet': return this.isInfinite(a) ? this.infinite(a) : `TLA.IsFinite(${x(a)})`;
      case 'Append': return `(${x(a)} + [${x(b)}])`;
      case 'Head': return `TLA.Head(${x(a)})`;
      case 'Tail': return `TLA.Tail(${x(a)})`;
      case '\\o': return `(${x(a)} + ${x(b)})`;
      case 'SubSeq': return `TLA.SubSeq(${x(a)}, ${x(b)}, ${x(c)})`;
      case ':>': return `map[${x(a)} := ${x(b)}]`;
      case '@@': return `TLA.Merge(${x(a)}, ${x(b)})`;
      case 'BOOLEAN': return '{false, true}';
      case 'Nat': case 'Int': case 'STRING': case 'Seq': case 'SUBSET': case '$SetOfFcns': case '$SetOfRcds':
        return this.infinite(n);
      default: throw new TranslationError(`${n.name.replace(/^\$/, '')} is outside the supported subset`, n.loc);
    }
  }

  equal(a, b) { return `(${a} == ${b})`; }

  select(whole, type, index, env, loc) {
    const x = prune(type);
    if (x.t === 'rec') return `${whole}.${this.field(index.value)}`;
    if (x.t === 'seq') return `TLA.SeqAt(${whole}, ${this.expr(index, env)})`;
    if (x.t === 'fun') return `TLA.At(${whole}, ${this.expr(index, env)})`;
    throw new TranslationError(`cannot index a ${show(type)}`, loc);
  }

  // [whole EXCEPT !path = value]; `@` in value is the part being replaced.
  update(whole, type, path, value, env, loc) {
    if (!path.length) return this.expr(value, { ...env, at: whole });
    const [index, ...rest] = path;
    const x = prune(type);
    const part = this.update(this.select(whole, type, index, env, loc), x.t === 'rec' ? x.fields[index.value] : x.t === 'seq' ? x.of : x.val, rest, value, env, loc);
    if (x.t === 'rec') return `${whole}.(${this.field(index.value)} := ${part})`;
    return `TLA.${x.t === 'seq' ? 'SeqPut' : 'Put'}(${whole}, ${this.expr(index, env)}, ${part})`;
  }

  // Sets with no finite Dafny value of their own.
  isInfinite(n) {
    if (n.k === 'let') return this.isInfinite(n.body);
    if (n.k !== 'ref') return false;
    if (n.kind === 'def' && !n.def.standard) return prune(this.types.results.get(n.def)).t === 'set' && this.isInfinite(n.def.body);
    if (['Nat', 'Int', 'STRING', 'Seq', 'SUBSET', '$SetOfFcns', '$SetOfRcds'].includes(n.name) && n.kind !== 'var' && n.kind !== 'const' && n.kind !== 'param') return true;
    if (isBuiltin(n, '\\union', '\\intersect', '\\')) return n.args.some((a) => this.isInfinite(a));
    if (isBuiltin(n, '$IfThenElse')) return n.args.slice(1).some((a) => this.isInfinite(a));
    if (isBuiltin(n, '$SubsetOf')) return this.isInfinite(n.binds[0].domain);
    return false;
  }

  // x \in S, by the meaning of S; needs no finite value for S.
  member(x, set, env) {
    const [a, b] = set.args ?? [];
    if (set.k === 'ref' && set.name === '..' && (set.kind === 'builtin' || set.def?.standard)) return `(${this.expr(a, env)} <= ${x} <= ${this.expr(b, env)})`;
    if (!this.isInfinite(set)) return `(${x} in ${this.expr(set, env)})`;
    if (set.k === 'let') return this.member(x, set.body, env);
    if (set.kind === 'def' && !set.def.standard) {
      if (set.args.length) throw new TranslationError(`${set.name} is an infinite set with parameters, which is outside the supported subset`, set.loc);
      return this.member(x, set.def.body, env);
    }
    switch (set.name) {
      case 'Nat': return `(${x} >= 0)`;
      case 'Int': case 'STRING': return 'true';
      case 'SUBSET': return this.subset(x, a, env, prune(this.typeOf(set)).of, set.loc);
      case 'Seq': {
        const i = this.binder('i');
        return this.all(`${i}: int`, `0 <= ${i} < |${x}|`, this.member(`${x}[${i}]`, a, env));
      }
      case '$SetOfFcns': {
        const type = prune(prune(this.typeOf(set)).of);
        const k = this.binder('k');
        const values = this.all(`${k}: ${this.type(type.key, set.loc, this.prefix ?? '')}`, `${k} in ${x}`, this.member(`${x}[${k}]`, b, env));
        const domain = this.isInfinite(a) ? this.infinite(a) : `${x}.Keys == ${this.expr(a, env)}`;
        return `(${domain} && ${values})`;
      }
      case '$SetOfRcds': return `(${set.args.map((p) => this.member(`${x}.${this.field(p.args[0].value)}`, p.args[1], env)).join(' && ')})`;
      case '\\union': return `(${this.member(x, a, env)} || ${this.member(x, b, env)})`;
      case '\\intersect': return `(${this.member(x, a, env)} && ${this.member(x, b, env)})`;
      case '\\': return `(${this.member(x, a, env)} && !(${this.member(x, b, env)}))`;
      case '$IfThenElse': return `(if ${this.expr(a, env)} then ${this.member(x, b, env)} else ${this.member(x, set.args[2], env)})`;
      default: return this.infinite(set);
    }
  }

  subset(x, set, env, type, loc) {
    if (!this.isInfinite(set)) return `(${x} <= ${this.expr(set, env)})`;
    const e = this.binder('e');
    return this.all(`${e}: ${this.type(prune(type).of, loc, this.prefix ?? '')}`, `${e} in ${x}`, this.member(e, set, env));
  }

  all(names, range, body) { return body === 'true' ? 'true' : `(forall ${names} ${QUIET} :: ${range} ==> ${body})`; }
}

// LET definitions become top-level functions; prefix them with the definition
// they came from.
function nameLets(n, owner) {
  if (n.k === 'let') {
    for (const d of n.defs) { d.owner ??= owner; nameLets(d.body, owner); }
    nameLets(n.body, owner);
  } else if (n.k === 'ref') {
    n.args.forEach((a) => nameLets(a, owner));
    n.binds?.forEach((b) => b.domain && nameLets(b.domain, owner));
  }
}

function unusedParam(p, def) {
  throw new TranslationError(`cannot tell the type of parameter ${p.name} of ${def.name}`, def.loc);
}

// A single guard, or one expression compared with different literals.
function exclusive(guards, text) {
  if (guards.length === 1) return true;
  const literal = (n) => (n.k === 'num' || n.k === 'str') && `${n.k} ${n.value}`;
  return guards.every((g) => isBuiltin(g, '=') && literal(g.args[1]))
    && new Set(guards.map((g) => text(g.args[0]))).size === 1
    && new Set(guards.map((g) => literal(g.args[1]))).size === guards.length;
}

// Act(x, y) with exactly the bound variables: Act's own predicate is the
// operation. Anything else (Act(x + 1), Act(x, x)) gets a wrapper.
function isPlainCall(node, params) {
  const uids = node.args.map((a) => (a.kind === 'param' ? a.uid : null));
  return uids.length === params.length && new Set(uids).size === uids.length && params.every((p) => uids.includes(p.uid));
}

function dafnyString(s, loc) {
  if (!/^[\x20-\x7e]*$/.test(s)) throw new TranslationError('only printable ASCII strings are supported', loc);
  return `"${s.replace(/["\\]/g, (ch) => `\\${ch}`)}"`;
}
