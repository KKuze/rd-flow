// TLA+ values as TLC prints them → values of the compiled Dafny model.

import { prune, show } from './types.js';

// → { k: 'int'|'str'|'bool'|'mv', v } | { k: 'set'|'seq', items } | { k: 'fun', pairs: [[k, v]] }
//   Records are functions over strings here, as they are in TLA+.
export function parseValue(text) {
  const re = /\s*(<<|>>|\|->|:>|@@|\.\.|[{}[\](),]|-?\d+|"(?:\\.|[^"\\])*"|[A-Za-z_0-9]+)/y;
  const tokens = [];
  re.lastIndex = 0;
  for (let end = text.trimEnd().length; re.lastIndex < end;) {
    const at = re.lastIndex;
    const m = re.exec(text);
    if (!m) throw new Error(`cannot read TLC value near '${text.slice(at, at + 40)}'`);
    tokens.push(m[1]);
  }
  let i = 0;
  const eat = (t) => {
    if (tokens[i] !== t) throw new Error(`cannot read TLC value: expected '${t}', got '${tokens[i]}' in '${text.slice(0, 80)}'`);
    i++;
  };
  const list = (close, item) => {
    const out = [];
    while (tokens[i] !== close) {
      out.push(item());
      if (tokens[i] !== close) eat(',');
    }
    i++;
    return out;
  };
  const atom = () => {
    const t = tokens[i++];
    if (t === '{') return { k: 'set', items: list('}', value) };
    if (t === '<<') return { k: 'seq', items: list('>>', value) };
    if (t === '[') return { k: 'fun', pairs: list(']', () => { const name = tokens[i++]; eat('|->'); return [{ k: 'str', v: name }, value()]; }) };
    if (t === '(') { const v = value(); eat(')'); return v; }
    if (t === 'TRUE' || t === 'FALSE') return { k: 'bool', v: t === 'TRUE' };
    if (/^-?\d+$/.test(t)) return { k: 'int', v: t };
    if (t?.[0] === '"') return { k: 'str', v: JSON.parse(t) };
    if (/^\w+$/.test(t ?? '')) return { k: 'mv', v: t };
    throw new Error(`cannot read TLC value '${text.slice(0, 80)}'`);
  };
  const value = () => {
    const first = atom();
    if (tokens[i] === '..') {
      i++;
      const last = atom();
      const items = [];
      for (let n = Number(first.v); n <= Number(last.v); n++) items.push({ k: 'int', v: String(n) });
      return { k: 'set', items };
    }
    if (tokens[i] !== ':>') return first;
    i++;
    const pairs = [[first, atom()]];
    while (tokens[i] === '@@') { i++; const key = atom(); eat(':>'); pairs.push([key, atom()]); }
    return { k: 'fun', pairs };
  };
  const out = value();
  if (i !== tokens.length) throw new Error(`cannot read TLC value '${text.slice(0, 80)}'`);
  return out;
}

// "/\ x = 1\n/\ y = <<2>>" → { x: '1', y: '<<2>>' }. A single variable has no /\.
export function parseState(text) {
  const out = {};
  for (const part of text.split(/(?:^|\n)\s*\/\\ (?=\w+ = )/).filter((s) => s.trim())) {
    const m = /^\s*(\w+) = ([\s\S]*)$/.exec(part);
    if (!m) throw new Error(`cannot read TLC state '${text.slice(0, 80)}'`);
    out[m[1]] = m[2].trim();
  }
  return out;
}

// `rt` is the loaded program: { _dafny, BigNumber, TLA, Model }.
export function toDafny(value, type, translation, rt) {
  const { _dafny, BigNumber, TLA, Model } = rt;
  const x = prune(type);
  const go = (v, t) => toDafny(v, t, translation, rt);
  const wrong = () => { throw new Error(`TLC has a ${value.k === 'mv' ? `model value (${value.v})` : value.k} where the translation inferred ${show(type)}; state the type in an ASSUME or an invariant`); };
  switch (x.t) {
    case 'int': return value.k === 'int' ? new BigNumber(value.v) : wrong();
    case 'bool': return value.k === 'bool' ? value.v : wrong();
    case 'str': return value.k === 'str' ? _dafny.Seq.UnicodeFromString(value.v) : wrong();
    case 'mv': return value.k === 'mv' ? TLA.ModelValue.create_ModelValue(_dafny.Seq.UnicodeFromString(value.v)) : wrong();
    case 'set': return value.k === 'set' ? _dafny.Set.fromElements(...value.items.map((v) => go(v, x.of))) : wrong();
    case 'seq': return value.k === 'seq' ? _dafny.Seq.of(...value.items.map((v) => go(v, x.of))) : wrong();
    case 'fun': {
      // TLC prints a function over 1..n as a tuple.
      const pairs = value.k === 'fun' ? value.pairs : value.k === 'seq' ? value.items.map((v, i) => [{ k: 'int', v: String(i + 1) }, v]) : wrong();
      return pairs.reduce((m, [k, v]) => m.update(go(k, x.key), go(v, x.val)), _dafny.Map.Empty.slice());
    }
    case 'rec': {
      if (value.k !== 'fun') wrong();
      const record = translation.record(x);
      const given = new Map(value.pairs.map(([k, v]) => [k.v, v]));
      if (given.size !== record.fields.length || record.fields.some((f) => !given.has(f.name))) wrong();
      return Model[mangle(record.name)][`create_${mangle(record.name)}`](...record.fields.map((f) => go(given.get(f.name), x.fields[f.name])));
    }
    default: return wrong();
  }
}

// How Dafny's JavaScript back end spells an identifier.
export const mangle = (name) => name.replace(/_/g, '__');
