// What the author's Dafny files may contain.
//
// `dafny verify` proves what it is asked to prove *given* everything a file
// tells it to believe. So rd-flow does not look for particular bad
// assumptions; it accepts only constructs that cannot introduce one:
//
//   - attributes come from a list of ones that steer the proof search.
//     Anything else ({:axiom}, {:extern}, {:verify false}, {:options …}, or
//     one a later Dafny adds) is refused until someone puts it on the list
//   - `assume` and `expect` are refused
//   - a function, method, lemma or constructor needs a body. Without one Dafny
//     believes its signature: a result type that has no values makes `false`
//     provable. Dafny warns only if there is an `ensures`
//   - `replaceable` and `abstract` modules and iterators are refused: they hold
//     declarations that are believed as they stand
//   - control characters are refused: Dafny ends a line at a carriage return,
//     where an editor or this file may see one long comment
//   - `include` stays inside dafny/, where every file is hashed and verified
//
// What else can be left out is left to Dafny: it reports a loop or `forall`
// without a body (as a warning, and warnings fail the run), and a constant or
// field without a value whose type may be empty (as an error).

import path from 'node:path';

const ALLOWED_ATTRIBUTES = new Set([
  'induction', 'trigger', 'fuel', 'opaque', 'split', 'split_here', 'focus', 'subsumption', 'tailrecursion',
  'vcs_split_on_every_assert', 'vcs_max_cost', 'vcs_max_splits', 'vcs_max_keep_going_splits',
  'isolate_assertions', 'rlimit', 'resource_limit', 'timeLimit', 'timeLimitMultiplier',
]);
// `old@L(…)` names a state; any other `@` is the newer attribute syntax.
const LABELLED = new Set(['old', 'unchanged', 'fresh', 'allocated']);

const REFUSED = {
  assume: 'it states something without proof',
  expect: 'it states something without proof',
  replaceable: 'Dafny does not report what has no body in there',
  replaces: 'Dafny does not report what has no body in there',
  abstract: 'Dafny does not report what has no body in there',
  iterator: 'Dafny believes what an iterator without a body claims',
};

const TOKEN = new RegExp([
  String.raw`\s+`,
  String.raw`//[^\n]*`,
  String.raw`(?<comment>/\*)`,
  String.raw`(?<verbatim>@"(?:[^"]|"")*")`,
  String.raw`(?<string>"(?:\\.|[^"\\\n])*")`,
  String.raw`(?<char>'(?:\\[^\n][^'\n]*|[^'\\\n])')`,
  String.raw`(?<attribute>\{\s*:\s*[^\s:}"]*)`,
  String.raw`(?<word>[\p{L}\p{N}_'?\\]+)`,
  String.raw`(?<other>\|\||[\s\S])`,
].join('|'), 'uy');

// → [{ type: 'word' | 'string' | 'verbatim' | 'char' | 'attribute' | 'other', text, line }]
export function tokens(text) {
  const out = [];
  let line = 1;
  let i = 0;
  while (i < text.length) {
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(text);
    let end = TOKEN.lastIndex;
    if (m.groups.comment) end = endOfComment(text, i);
    else for (const type of ['word', 'string', 'verbatim', 'char', 'attribute', 'other']) if (m.groups[type] !== undefined) out.push({ type, text: m[0], line });
    for (let j = i; j < end; j++) if (text[j] === '\n') line++;
    i = end;
  }
  return out;
}

function endOfComment(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text.startsWith('/*', i)) { depth++; i++; } else if (text.startsWith('*/', i)) { depth--; i++; if (!depth) return i + 1; }
  }
  return text.length;
}

// The text with comments blanked out, for "does this symbol occur".
export const withoutComments = (text) => tokens(text).map((t) => t.text).join(' ');

const CALLABLE = new Set(['method', 'lemma', 'function', 'predicate', 'constructor',
  'colemma', 'copredicate', 'comethod']);
// Words after which a declaration cannot go on.
const NEXT = new Set([...CALLABLE, 'module', 'import', 'export', 'include', 'class', 'trait', 'datatype', 'codatatype',
  'newtype', 'type', 'const', 'ghost', 'static', 'opaque', 'twostate', 'iterator', 'abstract', 'replaceable']);
// Words that an expression follows, so that a `{` after them starts a set or
// a block that belongs to them. After any other word an operand has ended.
const BEFORE_OPERAND = new Set(['requires', 'ensures', 'reads', 'modifies', 'decreases', 'invariant', 'in', 'then', 'else', 'if',
  'match', 'case', 'by', 'calc', 'multiset', 'iset', 'set', 'map', 'imap', 'forall', 'exists', 'returns', 'assert', 'assume', 'reveal',
  'var', 'old', 'while', 'for', 'return', 'new', 'print', 'label', 'where', 'extends', 'witness', 'is', 'as']);
const COMPREHENSION = new Set(['set', 'iset', 'map', 'imap', 'forall', 'exists']);
const CLAUSES = new Set(['requires', 'ensures', 'reads', 'modifies', 'decreases']);
const OPEN = { '{': '}', '(': ')', '[': ']' };

// Does the declaration whose keyword is list[start] have a body? The body is
// the first `{` outside brackets where no expression can go on: after a
// complete operand, where a set display cannot stand. Where that cannot be
// told from here (`x is set<int> {`, a `match` without braces), the answer is no: a refused
// file can be written differently, an accepted hole cannot be noticed.
function hasBody(list, start) {
  let depth = 0;
  let operand = false; // has an operand just ended?
  let clause = false; // past the signature?
  let blocks = 0; // `match x` or `calc ==#[k]` seen, its `{` not yet
  // A `|` after an operand closes `|s|`, or separates as in `set x | x > 0`.
  const bars = []; // '|' or 'comprehension', the innermost last
  for (let i = start + 1; i < list.length; i++) {
    const t = list[i];
    const opens = t.type === 'attribute' || (t.type === 'other' && t.text in OPEN);
    if (depth) {
      if (opens) depth++;
      else if (t.type === 'other' && '})]'.includes(t.text)) depth--;
      continue;
    }
    if (t.type === 'attribute') depth++; // leaves `operand` as it was
    else if (opens) {
      if (t.text === '{' && (operand || list[i - 1].text === 'calc')) {
        if (!blocks) return true;
        blocks--;
      }
      depth++;
      operand = true;
    } else if (t.type === 'word') {
      if (NEXT.has(t.text)) return false;
      if (CLAUSES.has(t.text)) clause = true;
      if (t.text === 'match' || t.text === 'calc') blocks++;
      if (COMPREHENSION.has(t.text) && !['<', '[', '{'].includes(list[i + 1]?.text)) bars.push('comprehension');
      operand = !BEFORE_OPERAND.has(t.text);
    } else if (t.text === '|' && t.type === 'other') {
      if (operand) operand = bars.pop() === '|';
      else bars.push('|');
    } else if (t.type === 'other') {
      if (t.text === '}') return false; // the enclosing module or type ends
      // `>` ends a type in a signature and compares in a clause; `*` stands
      // for anything in `decreases *`.
      if (t.text === ':' && list[i - 1].text === ':' && bars.at(-1) === 'comprehension') bars.pop();
      operand = (t.text === '>' && !clause) || (t.text === '*' && CLAUSES.has(list[i - 1].text));
    } else operand = true;
  }
  return false;
}

// files: [{ file (path from dafny/), text }] → problems, empty when clean.
// `known` are the generated files that may be included as well.
export function sourceProblems(files, known = []) {
  const allowed = new Set([...files.map((f) => f.file), ...known]);
  return files.flatMap(({ file, text }) => {
    const out = [];
    const odd = /(?!\t|\r?\n)[\p{C}\u2028\u2029]/u.exec(text.replace(/^\uFEFF/, ''));
    if (odd) {
      const code = odd[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
      out.push(`${file}:${odd.input.slice(0, odd.index).split('\n').length}: the character U+${code} is not allowed: Dafny may read this line differently from how it looks`);
    }
    const list = tokens(text);
    list.forEach((t, i) => {
      const at = `${file}:${t.line}`;
      if (t.type === 'attribute') {
        const name = t.text.replace(/^\{\s*:\s*/, '');
        if (!ALLOWED_ATTRIBUTES.has(name)) out.push(`${at}: attribute {:${name}} is not allowed: it can make Dafny accept something unproved`);
      } else if (t.type === 'other' && t.text === '@' && !(list[i - 1]?.type === 'word' && LABELLED.has(list[i - 1].text))) {
        out.push(`${at}: @${list[i + 1]?.text ?? ''} is not allowed: use the {:attribute} form`);
      } else if (t.type === 'word' && Object.hasOwn(REFUSED, t.text)) {
        out.push(`${at}: '${t.text}' is not allowed: ${REFUSED[t.text]}`);
      } else if (t.type === 'word' && CALLABLE.has(t.text) && !(t.text === 'method' && list[i - 1]?.text === 'by')) {
        if (!hasBody(list, i)) {
          const name = list.slice(i + 1).find((x) => x.type === 'word');
          out.push(`${at}: ${t.text} ${name?.text ?? ''} has no body, or none that rd-flow can make out: Dafny believes what its signature says`);
        }
      } else if (t.type === 'word' && t.text === 'include') {
        const arg = list[i + 1];
        const target = arg?.type === 'string' && !arg.text.includes('\\')
          ? path.posix.normalize(path.posix.join(path.posix.dirname(file), arg.text.slice(1, -1))) : null;
        if (!target || !allowed.has(target)) out.push(`${at}: include ${arg?.text ?? ''} is not a .dfy file inside dafny/`);
      }
    });
    return out;
  });
}
