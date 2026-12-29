// TLA+ front end: SANY's own parse of a module, as a small JS syntax tree.
//
// rd-flow does not parse TLA+ itself. `tla2sany.xml.XMLExporter` ships in
// tla2tools.jar and prints the tree TLC works from — operators resolved,
// precedence and junction lists settled — so the translation cannot disagree
// with TLC about what the text means.
//
// Node shapes (`loc` is "line:column" in `file`):
//   { k: 'num', value }  { k: 'str', value }  { k: 'at' }
//   { k: 'ref', kind: 'var' | 'const' | 'param' | 'def' | 'builtin', name, def?, args, binds? }
//   { k: 'let', defs, body }
// where a bound quantifier/comprehension carries
//   binds: [{ names: [param], tuple: bool, domain }]
// Anything else becomes { k: 'unsupported', what } and is reported only if
// the translation actually reaches it.

import path from 'node:path';

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unescapeXml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, e) => {
  if (e[0] !== '#') return ENTITIES[e] ?? whole;
  return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
});

// Minimal parser for the exporter's output: elements and text, no attributes
// that matter, no CDATA.
export function parseXml(text) {
  const root = { tag: '#root', children: [], text: '' };
  const stack = [root];
  const re = /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<(\/?)([\w.$-]+)[^>]*?(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(text))) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) top.text += unescapeXml(m[4]);
    else if (m[2] === undefined) continue;
    else if (m[1]) {
      if (top.tag !== m[2]) throw new Error(`malformed SANY XML: </${m[2]}> closes <${top.tag}>`);
      stack.pop();
    } else {
      const el = { tag: m[2], children: [], text: '' };
      top.children.push(el);
      if (!m[3]) stack.push(el);
    }
  }
  if (stack.length !== 1) throw new Error(`malformed SANY XML: <${stack[stack.length - 1].tag}> is not closed`);
  return root.children[0];
}

const child = (el, tag) => el?.children.find((c) => c.tag === tag);
const textOf = (el, tag) => child(el, tag)?.text.trim();

// XMLExporter output → { module, variables, constants, defs, assumes, files }
//   as the root module sees them, with what it EXTENDS.
//   defs: Map(name → { name, params, body, loc }), without the standard modules'
//   own definitions, which stay by-name builtins ({ standard: 'Naturals' }).
export function loadModule(xml) {
  const doc = parseXml(xml.slice(xml.indexOf('<')));
  const rootName = textOf(doc, 'RootModule');
  const byUid = new Map();
  for (const entry of child(doc, 'context').children) byUid.set(textOf(entry, 'UID'), entry.children.find((c) => c.tag !== 'UID'));

  const defCache = new Map();
  const locOf = (el) => {
    const l = child(el, 'location');
    if (!l) return null;
    return {
      file: textOf(l, 'filename'),
      line: Number(textOf(child(l, 'line'), 'begin')),
      column: Number(textOf(child(l, 'column'), 'begin')),
      endLine: Number(textOf(child(l, 'line'), 'end')),
      endColumn: Number(textOf(child(l, 'column'), 'end')),
    };
  };
  const unsupported = (el, what) => ({ k: 'unsupported', what, loc: locOf(el) });

  function paramOf(uid) {
    const el = byUid.get(uid);
    return { uid, name: textOf(el, 'uniquename'), arity: Number(textOf(el, 'arity') ?? 0) };
  }

  function defOf(uid) {
    if (defCache.has(uid)) return defCache.get(uid);
    const el = byUid.get(uid);
    const def = { uid, name: textOf(el, 'uniquename'), loc: locOf(el), params: [], body: null, recursive: !!child(el, 'recursive') };
    defCache.set(uid, def); // before the body: definitions may be recursive
    def.params = (child(el, 'params')?.children ?? []).map((lp) => paramOf(textOf(child(lp, 'FormalParamNodeRef'), 'UID')));
    def.standard = STANDARD.has(def.loc?.file) ? def.loc.file : null;
    const body = child(el, 'body')?.children[0];
    if (!def.standard) def.body = body ? node(body) : unsupported(el, `definition of ${def.name}`);
    return def;
  }

  function node(el) {
    const loc = locOf(el);
    switch (el.tag) {
      case 'NumeralNode': return { k: 'num', value: textOf(el, 'IntValue'), loc };
      case 'StringNode': return { k: 'str', value: child(el, 'StringValue')?.text ?? '', loc };
      case 'AtNode': return { k: 'at', loc };
      case 'LetInNode': {
        const uids = (child(el, 'opDefs')?.children ?? []).filter((r) => r.tag === 'UserDefinedOpKindRef').map((r) => textOf(r, 'UID'));
        return { k: 'let', defs: uids.map(defOf), body: node(child(el, 'body').children[0]), loc };
      }
      case 'OpApplNode': {
        const ref = child(el, 'operator').children[0];
        const uid = textOf(ref, 'UID');
        const args = (child(el, 'operands')?.children ?? []).map(node);
        const binds = (child(el, 'boundSymbols')?.children ?? []).map((b) => bound(b));
        const base = { k: 'ref', args, loc, ...(binds.length && { binds }) };
        if (ref.tag === 'OpDeclNodeRef') {
          const decl = byUid.get(uid);
          // SANY's kind: 2 = CONSTANT, 3 = VARIABLE.
          return { ...base, kind: textOf(decl, 'kind') === '3' ? 'var' : 'const', name: textOf(decl, 'uniquename') };
        }
        if (ref.tag === 'FormalParamNodeRef') return { ...base, kind: 'param', name: textOf(byUid.get(uid), 'uniquename'), uid };
        if (ref.tag === 'BuiltInKindRef') return { ...base, kind: 'builtin', name: textOf(byUid.get(uid), 'uniquename') };
        if (ref.tag === 'UserDefinedOpKindRef') {
          const def = defOf(uid);
          if (def.recursive) return unsupported(el, `the recursive definition ${def.name}`);
          return { ...base, kind: 'def', name: def.name, def };
        }
        return unsupported(el, ref.tag);
      }
      default: return unsupported(el, el.tag);
    }
  }

  function bound(el) {
    const names = el.children.filter((c) => c.tag === 'FormalParamNodeRef').map((r) => paramOf(textOf(r, 'UID')));
    if (el.tag === 'unbound') return { names, tuple: false, domain: null };
    const domain = el.children.find((c) => c.tag !== 'FormalParamNodeRef' && c.tag !== 'tuple');
    return { names, tuple: !!child(el, 'tuple'), domain: domain ? node(domain) : null };
  }

  const out = { module: rootName, variables: [], constants: [], defs: new Map(), assumes: [], files: new Map(), names: new Set() };
  // Where each of the model's own files ends, by module name.
  for (const el of byUid.values()) {
    if (el?.tag === 'ModuleNode' && !STANDARD.has(textOf(el, 'uniquename')) && locOf(el)?.file === textOf(el, 'uniquename')) out.files.set(textOf(el, 'uniquename'), locOf(el));
  }
  // What the root module can name is what SANY lists for it. The rest of the
  // table has more: LOCAL definitions of other modules, LET definitions, and
  // whatever an instantiated module declares.
  const root = [...byUid.values()].find((el) => el?.tag === 'ModuleNode' && textOf(el, 'uniquename') === rootName);
  if (!root) throw new Error(`SANY XML has no module ${rootName}`);
  for (const ref of root.children) {
    const uid = textOf(ref, 'UID');
    const el = byUid.get(uid);
    if (uid && el) out.names.add(textOf(el, 'uniquename'));
    if (!uid || STANDARD.has(locOf(el)?.file)) continue;
    if (ref.tag === 'OpDeclNodeRef') {
      const decl = { name: textOf(el, 'uniquename'), arity: Number(textOf(el, 'arity') ?? 0), loc: locOf(el) };
      (textOf(el, 'kind') === '3' ? out.variables : out.constants).push(decl);
    } else if (ref.tag === 'UserDefinedOpKindRef') {
      const def = defOf(uid);
      out.defs.set(def.name, def);
    } else if (ref.tag === 'AssumeNodeRef') {
      const body = child(el, 'body')?.children[0];
      out.assumes.push(body ? node(body) : unsupported(el, 'ASSUME'));
    }
  }
  const order = (a, b) => (a.loc.file === b.loc.file
    ? a.loc.line - b.loc.line || a.loc.column - b.loc.column
    : a.loc.file < b.loc.file ? -1 : 1);
  out.variables.sort(order);
  out.constants.sort(order);
  return out;
}

const STANDARD = new Set(['Naturals', 'Integers', 'Sequences', 'FiniteSets', 'TLC', 'Reals', 'Bags', 'TLCExt', 'Randomization', 'Json', 'Toolbox', 'RealTime', 'ProtoReals', 'Peano', 'TLAPS', '--TLA+ BUILTINS--']);

export const locText = (loc) => (loc ? `${path.basename(loc.file ?? '?')}.tla:${loc.line}:${loc.column}` : 'model.tla');
