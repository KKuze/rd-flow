// The parts of a TLC .cfg file the translation needs: which operators are the
// specification and its invariants, and what the constants were set to.

const SECTIONS = {
  CONSTANT: 'constants', CONSTANTS: 'constants',
  INVARIANT: 'invariants', INVARIANTS: 'invariants',
  PROPERTY: 'properties', PROPERTIES: 'properties',
  SPECIFICATION: 'specification', INIT: 'init', NEXT: 'next',
  CONSTRAINT: 'limits', CONSTRAINTS: 'limits', ACTION_CONSTRAINT: 'limits', ACTION_CONSTRAINTS: 'limits',
  SYMMETRY: 'limits', VIEW: 'limits', CHECK_DEADLOCK: 'other', POSTCONDITION: 'other', ALIAS: 'other', TYPE: 'other', TYPE_CONSTRAINT: 'other',
};

// → { constants: string, specification, init, next, invariants: [], properties: [], limits: [] }
//   `constants` keeps the assignments' text; see constantAssignments().
//   `limits` are the entries that make TLC look at fewer states.
export function parseConfig(text) {
  const plain = stripTlaComments(text);
  const out = { constants: '', specification: null, init: null, next: null, invariants: [], properties: [], limits: [] };
  const re = /"[^"\n]*"|[A-Za-z_][A-Za-z0-9_]*/g;
  const marks = [];
  let m;
  while ((m = re.exec(plain))) if (Object.hasOwn(SECTIONS, m[0])) marks.push({ section: SECTIONS[m[0]], word: m[0], start: m.index, body: re.lastIndex });
  marks.forEach((mark, i) => {
    const body = plain.slice(mark.body, marks[i + 1]?.start ?? plain.length).trim();
    if (mark.section === 'constants') out.constants += `${body}\n`;
    else if (mark.section === 'invariants' || mark.section === 'properties') out[mark.section].push(...body.split(/[\s,]+/).filter(Boolean));
    else if (mark.section === 'limits') out.limits.push(`${mark.word} ${body.replace(/\s+/g, ' ')}`);
    else if (mark.section !== 'other') out[mark.section] = body;
  });
  return out;
}

// "Max = 3  None = None  Proc <- MCProc" → [{ name, op: '=' | '<-', value }]
export function constantAssignments(text) {
  const re = /"(?:\\.|[^"\\\n])*"|([A-Za-z_][A-Za-z0-9_]*)\s*(=|<-)/g;
  const heads = [];
  let m;
  while ((m = re.exec(text))) if (m[1]) heads.push({ name: m[1], op: m[2], start: m.index, body: re.lastIndex });
  return heads.map((h, i) => ({ name: h.name, op: h.op, value: text.slice(h.body, heads[i + 1]?.start ?? text.length).trim() }));
}

// Model values written only inside other values, e.g. Procs = {p1, p2}.
export function innerModelValues(assignments) {
  const known = new Set(assignments.map((a) => a.name));
  return new Set(assignments.filter((a) => a.op === '=')
    .flatMap((a) => a.value.replace(/"(?:\\.|[^"\\\n])*"/g, '').match(/[A-Za-z_]\w*/g) ?? [])
    .filter((v) => !known.has(v) && v !== 'TRUE' && v !== 'FALSE'));
}

// Blanks `\* …` and nested `(* … *)` comments; strings are left alone.
export function stripTlaComments(text) {
  let out = '';
  let depth = 0;
  for (let i = 0; i < text.length;) {
    const two = text.slice(i, i + 2);
    if (two === '(*') { depth++; i += 2; out += '  '; } else if (depth && two === '*)') { depth--; i += 2; out += '  '; } else if (depth) { out += text[i] === '\n' ? '\n' : ' '; i++; } else if (two === '\\*') {
      while (i < text.length && text[i] !== '\n' && text[i] !== '\r') { out += ' '; i++; }
    } else if (text[i] === '"') {
      const end = /"(?:\\.|[^"\\\n])*"?/y;
      end.lastIndex = i;
      const s = end.exec(text)[0];
      out += s;
      i += s.length;
    } else { out += text[i]; i++; }
  }
  return out;
}
