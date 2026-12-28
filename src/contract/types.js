// Type inference for the translated TLA+ subset.
//
// TLA+ is untyped, Dafny is not. Types are inferred by unification from how
// values are used (`Max \in Nat`, `x + 1`, `f[c] = "pending"`), so nobody has
// to annotate — and where usage does not settle a type, or settles two, the
// translation stops instead of guessing.
//
// Types:  { t: 'int' | 'bool' | 'str' | 'mv' }          mv = TLC model value
//         { t: 'set' | 'seq', of }   { t: 'fun', key, val }
//         { t: 'rec', fields: { name: type } }   { t: 'var', ref }

import { locText } from './sany.js';

export class TranslationError extends Error {
  constructor(message, loc) {
    super(`${locText(loc)}: ${message}`);
    this.name = 'TranslationError';
  }
}

export const INT = { t: 'int' };
export const BOOL = { t: 'bool' };
export const STR = { t: 'str' };
export const MV = { t: 'mv' };
export const setOf = (of) => ({ t: 'set', of });
export const seqOf = (of) => ({ t: 'seq', of });
export const fun = (key, val) => ({ t: 'fun', key, val });
export const fresh = () => ({ t: 'var', ref: null });

export function prune(type) {
  let x = type;
  while (x.t === 'var' && x.ref) x = x.ref;
  return x;
}

const NAMES = { int: 'integer', bool: 'boolean', str: 'string', mv: 'model value' };
export function show(type) {
  const x = prune(type);
  switch (x.t) {
    case 'set': return `set of ${show(x.of)}`;
    case 'seq': return `sequence of ${show(x.of)}`;
    case 'fun': return `function from ${show(x.key)} to ${show(x.val)}`;
    case 'rec': return `record [${Object.entries(x.fields).map(([k, v]) => `${k}: ${show(v)}`).join(', ')}]`;
    case 'var': return 'unknown';
    default: return NAMES[x.t];
  }
}

function occurs(v, type) {
  const x = prune(type);
  if (x === v) return true;
  if (x.t === 'rec') return Object.values(x.fields).some((f) => occurs(v, f));
  return ['of', 'key', 'val'].some((k) => x[k] && occurs(v, x[k]));
}

export function unify(a, b, loc) {
  const x = prune(a);
  const y = prune(b);
  if (x === y) return;
  const clash = () => { throw new TranslationError(`used both as ${show(a)} and as ${show(b)}`, loc); };
  if (x.t === 'var' || y.t === 'var') {
    const [v, other] = x.t === 'var' ? [x, y] : [y, x];
    if (occurs(v, other)) clash();
    v.ref = other;
    return;
  }
  if (x.t !== y.t) clash();
  if (x.t === 'set' || x.t === 'seq') unify(x.of, y.of, loc);
  if (x.t === 'fun') { unify(x.key, y.key, loc); unify(x.val, y.val, loc); }
  if (x.t === 'rec') {
    const names = Object.keys(x.fields).sort();
    if (names.join() !== Object.keys(y.fields).sort().join()) clash();
    for (const n of names) unify(x.fields[n], y.fields[n], loc);
  }
}

// Infers a type for every node reachable from `roots`.
//   → { typeOf(node), variables: {name: type}, constants: {name: type}, params: Map(uid → type), defs: Set }
export function inferTypes(module, roots) {
  const nodeTypes = new Map();
  const params = new Map();
  const results = new Map(); // def → result type
  const variables = Object.fromEntries(module.variables.map((v) => [v.name, fresh()]));
  const constants = Object.fromEntries(module.constants.map((c) => [c.name, fresh()]));
  const deferred = []; // applications whose operand type is not known yet
  const active = new Set();

  const paramType = (p) => {
    if (!params.has(p.uid)) params.set(p.uid, fresh());
    return params.get(p.uid);
  };

  function infer(n, at) {
    const type = compute(n, at);
    nodeTypes.set(n, type);
    return type;
  }
  const expect = (n, type, at) => unify(infer(n, at), type, n.loc);

  function defResult(def, loc) {
    if (active.has(def)) throw new TranslationError(`recursive operator ${def.name} is outside the supported subset`, loc);
    if (results.has(def)) return results.get(def);
    for (const p of def.params) {
      if (p.arity) throw new TranslationError(`operator ${def.name} takes an operator as argument, which is outside the supported subset`, loc);
    }
    if (def.recursive) throw new TranslationError(`recursive operator ${def.name} is outside the supported subset`, loc);
    active.add(def);
    const type = infer(def.body, null);
    active.delete(def);
    results.set(def, type);
    return type;
  }

  function bindAll(n, at) {
    for (const b of n.binds) {
      if (!b.domain) throw new TranslationError('unbounded quantifiers are outside the supported subset', n.loc);
      if (b.tuple) throw new TranslationError('binding a tuple (<<x, y>> \\in S) is outside the supported subset', n.loc);
      const elem = fresh();
      expect(b.domain, setOf(elem), at);
      for (const name of b.names) unify(paramType(name), elem, n.loc);
    }
  }

  // f[x] / f.x / EXCEPT path step: a function, a sequence or a record.
  function select(container, indexNode, loc, at) {
    const result = fresh();
    const isName = indexNode.k === 'str';
    const index = isName ? STR : infer(indexNode, at);
    if (isName) nodeTypes.set(indexNode, STR);
    const attempt = (last) => {
      const c = prune(container);
      if (c.t === 'var') {
        if (!last) return false;
        throw new TranslationError('cannot tell whether this is a function, a sequence or a record; state its type in an invariant', loc);
      }
      if (c.t === 'fun') { unify(index, c.key, loc); unify(result, c.val, loc); } else if (c.t === 'seq') { unify(index, INT, loc); unify(result, c.of, loc); } else if (c.t === 'rec' && isName) {
        const f = c.fields[indexNode.value];
        if (!f) throw new TranslationError(`record has no field '${indexNode.value}'`, loc);
        unify(result, f, loc);
      } else throw new TranslationError(`cannot index a ${show(c)} here`, loc);
      return true;
    };
    if (!attempt(false)) deferred.push(attempt);
    return result;
  }

  const recordOf = (n, at, wrap) => {
    const fields = {};
    for (const pair of n.args) {
      const v = infer(pair.args[1], at);
      if (wrap) {
        const elem = fresh();
        unify(v, setOf(elem), pair.loc);
        fields[pair.args[0].value] = elem;
      } else fields[pair.args[0].value] = v;
    }
    return { t: 'rec', fields };
  };

  function compute(n, at) {
    switch (n.k) {
      case 'num': return INT;
      case 'str': return STR;
      case 'at':
        if (!at) throw new TranslationError('@ outside EXCEPT', n.loc);
        return at;
      case 'let': return infer(n.body, at);
      case 'unsupported': throw new TranslationError(`${n.what} is outside the supported subset`, n.loc);
      default:
    }
    if (n.kind === 'var') return variables[n.name];
    if (n.kind === 'const') {
      if (n.args.length) throw new TranslationError(`constant operator ${n.name} is outside the supported subset`, n.loc);
      return constants[n.name];
    }
    if (n.kind === 'param') {
      if (n.args.length) throw new TranslationError(`operator argument ${n.name} is outside the supported subset`, n.loc);
      return paramType(n);
    }
    if (n.kind === 'def' && !n.def.standard) {
      const result = defResult(n.def, n.loc);
      n.args.forEach((a, i) => unify(infer(a, at), paramType(n.def.params[i]), a.loc));
      return result;
    }
    return builtin(n, at);
  }

  function builtin(n, at) {
    const [a, b] = n.args;
    const every = (type, result) => { n.args.forEach((x) => expect(x, type, at)); return result; };
    switch (n.name) {
      case 'TRUE': case 'FALSE': return BOOL;
      case '$ConjList': case '$DisjList': case '\\land': case '\\lor': case '\\lnot': case '=>': case '\\equiv': return every(BOOL, BOOL);
      case '=': case '/=': {
        unify(infer(a, at), infer(b, at), n.loc);
        return BOOL;
      }
      case "'": return infer(a, at);
      case 'UNCHANGED': unchangedParts(a).forEach((x) => infer(x, at)); return BOOL;
      case '$BoundedForall': case '$BoundedExists': bindAll(n, at); expect(a, BOOL, at); return BOOL;
      case '$IfThenElse': {
        expect(a, BOOL, at);
        const type = infer(b, at);
        expect(n.args[2], type, at);
        return type;
      }
      case '$Case': {
        const type = fresh();
        for (const arm of n.args) {
          if (!isOther(arm.args[0])) expect(arm.args[0], BOOL, at);
          expect(arm.args[1], type, at);
        }
        return type;
      }
      case '\\in': case '\\notin': {
        const elem = infer(a, at);
        expect(b, setOf(elem), at);
        return BOOL;
      }
      case '\\subseteq': { const s = setOf(fresh()); return every(s, BOOL); }
      case '\\union': case '\\intersect': case '\\': { const s = setOf(fresh()); return every(s, s); }
      case '$SetEnumerate': { const e = fresh(); return every(e, setOf(e)); }
      case '$SubsetOf': bindAll(n, at); expect(a, BOOL, at); return setOf(paramType(n.binds[0].names[0]));
      case '$SetOfAll': bindAll(n, at); return setOf(infer(a, at));
      case 'SUBSET': { const s = setOf(fresh()); return every(s, setOf(s)); }
      case 'BOOLEAN': return setOf(BOOL);
      case 'STRING': return setOf(STR);
      case 'Nat': case 'Int': return setOf(INT);
      case '$FcnConstructor': {
        if (n.binds.length !== 1 || n.binds[0].names.length !== 1) throw new TranslationError('functions of several arguments are outside the supported subset', n.loc);
        bindAll(n, at);
        return fun(paramType(n.binds[0].names[0]), infer(a, at));
      }
      case '$SetOfFcns': {
        const [k, v] = [fresh(), fresh()];
        expect(a, setOf(k), at);
        expect(b, setOf(v), at);
        return setOf(fun(k, v));
      }
      case '$FcnApply': case '$RcdSelect': return select(infer(a, at), b, n.loc, at);
      case 'DOMAIN': {
        const [f, key] = [infer(a, at), fresh()];
        const attempt = (last) => {
          const c = prune(f);
          if (c.t === 'var' && !last) return false;
          if (c.t === 'fun') unify(key, c.key, n.loc);
          else if (c.t === 'seq') unify(key, INT, n.loc);
          else throw new TranslationError(`DOMAIN of a ${show(c)} is outside the supported subset`, n.loc);
          return true;
        };
        if (!attempt(false)) deferred.push(attempt);
        return setOf(key);
      }
      case '$Except': {
        const whole = infer(a, at);
        for (const pair of n.args.slice(1)) {
          let part = whole;
          for (const step of pair.args[0].args) part = select(part, step, pair.loc, at);
          expect(pair.args[1], part, part);
        }
        return whole;
      }
      case '$RcdConstructor': return recordOf(n, at, false);
      case '$SetOfRcds': return setOf(recordOf(n, at, true));
      case '$Tuple': { // `<<a, b>>`: a sequence; mixed element types clash here
        const e = fresh();
        return every(e, seqOf(e));
      }
      case '+': case '-': case '*': case '\\div': case '%': case '-.': return every(INT, INT);
      case '<': case '>': case '\\leq': case '\\geq': return every(INT, BOOL);
      case '..': return every(INT, setOf(INT));
      case 'Cardinality': return every(setOf(fresh()), INT);
      case 'IsFiniteSet': return every(setOf(fresh()), BOOL);
      case 'Len': return every(seqOf(fresh()), INT);
      case 'Append': { const e = fresh(); expect(a, seqOf(e), at); expect(b, e, at); return seqOf(e); }
      case 'Head': { const e = fresh(); return every(seqOf(e), e); }
      case 'Tail': { const s = seqOf(fresh()); return every(s, s); }
      case '\\o': { const s = seqOf(fresh()); return every(s, s); }
      case 'SubSeq': { const s = seqOf(fresh()); expect(a, s, at); expect(b, INT, at); expect(n.args[2], INT, at); return s; }
      case 'Seq': { const e = fresh(); expect(a, setOf(e), at); return setOf(seqOf(e)); }
      case ':>': return fun(infer(a, at), infer(b, at));
      case '@@': { const f = fun(fresh(), fresh()); return every(f, f); }
      default:
        throw new TranslationError(`${n.name.replace(/^\$/, '')} is outside the supported subset`, n.loc);
    }
  }

  roots.forEach((r) => infer(r, null));
  // Settle postponed selections; each round may unlock others.
  for (let pending = deferred.splice(0); pending.length;) {
    const rest = pending.filter((attempt) => !attempt(false));
    if (rest.length === pending.length) rest.forEach((attempt) => attempt(true));
    pending = [...rest, ...deferred.splice(0)];
  }
  // A constant that is only ever compared is what TLC calls a model value.
  for (const type of Object.values(constants)) defaultToModelValue(type);
  return { typeOf: (n) => nodeTypes.get(n), variables, constants, params, results };
}

function defaultToModelValue(type) {
  const x = prune(type);
  if (x.t === 'var') x.ref = MV;
  else if (x.t === 'rec') Object.values(x.fields).forEach(defaultToModelValue);
  else ['of', 'key', 'val'].forEach((k) => x[k] && defaultToModelValue(x[k]));
}

// SANY prints CASE's OTHER guard as a string node; a real string can never
// be a guard, so the two cannot be confused.
export const isOther = (n) => n.k === 'str';

// UNCHANGED <<x, vars>>: a tuple of mixed types is fine here because it only
// means "each part is unchanged". Follows definitions such as `vars`.
export function unchangedParts(n) {
  if (n.k === 'ref' && n.name === '$Tuple' && n.kind === 'builtin') return n.args.flatMap(unchangedParts);
  if (n.k === 'ref' && n.kind === 'def' && !n.def.standard && !n.args.length && n.def.body) {
    const parts = unchangedParts(n.def.body);
    if (parts.length !== 1 || parts[0] !== n.def.body) return parts;
  }
  return [n];
}
