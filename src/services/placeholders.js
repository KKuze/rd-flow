// Has somebody filled in the documents that came from a template?
//
// brief.md, requirements.md and plan.md are prose, so whether they say the
// right thing is for a person to judge. What can be told is that a line was
// left as the template had it: a list item with nothing in it (`- F1.`,
// `2.`), a label with nothing after it (`- Property tests:`), and a line that
// consists of text in parentheses, which is how the templates say what
// belongs there. Each has to be written or deleted, and something other than
// the template has to remain.

import { templateSources } from './templates.js';
import { readFile } from '../utils/fs.js';

const ITEM = /^(\s*)(?:[-*+]|\d+[.)])(?:\s+(?:\[[ xX]\]\s*)?(.*))?$/;
const ID = /^(?:\*\*)?[A-Za-z]{1,5}\d+(?:\*\*)?[.:)]?(?:\*\*)?(?:\s+|$)/; // F1. NF2: **INV3**
const PARENTHESES = /^\((?:[^()]|\([^()]*\))*\)[.]?$/;

// → [{ line, text }] for the lines left open, plus whether anything was written.
// `templates`: the texts it may have come from.
export function unfilled(text, ...templates) {
  const original = templateLines(templates.join('\n'));
  const open = [];
  let written = false;
  const lines = withoutHtmlComments(text).split(/\r?\n/);
  let fence = false;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) { fence = !fence; return; }
    if (!line || (!fence && /^(#|>|([-*_])(\s*\2){2,}$)/.test(line))) return;
    if (!fence && isOpen(lines, i, original)) open.push({ line: i + 1, text: line });
    else if (!original.has(line)) written = true;
  });
  return { open, written };
}

// The lines of the template. `{{name}}` in it stands for what was filled
// in when the document was created; a line of nothing else (`{{summary}}`) is
// the author's.
function templateLines(template) {
  const VAR = /\{\{[^}]*\}\}/;
  const patterns = template.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.replace(VAR, '').trim())
    .map((l) => new RegExp(`^${l.split(VAR).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`));
  return { has: (line) => patterns.some((p) => p.test(line)) };
}

function isOpen(lines, i, original) {
  const line = lines[i].trim();
  const item = ITEM.exec(lines[i]);
  if (!item) return PARENTHESES.test(line);
  const body = (item[2] ?? '').replace(ID, '').trim();
  if (PARENTHESES.test(body)) return true;
  // `- Term: definition` is an example, not a placeholder by its form.
  if (body && !body.endsWith(':')) return original.has(line);
  // The rest may follow, indented, on the next lines.
  const next = lines.slice(i + 1).find((l) => l.trim());
  return !(next && /^\s*/.exec(next)[0].length > item[1].length);
}

// Blanked rather than removed, so that line numbers stay right.
const withoutHtmlComments = (text) => text.replace(/<!--[\s\S]*?(?:-->|$)/g, (c) => c.replace(/[^\r\n]/g, ''));

// Problems of one document, as text for a blocker.
export function placeholderProblems(projectRoot, file, name) {
  const { open, written } = unfilled(readFile(file), ...templateSources(projectRoot, name));
  if (!written) return [`${name} says nothing beyond its template`];
  if (!open.length) return [];
  const shown = open.slice(0, 5).map(({ line, text }) => `${line} \`${text.length > 40 ? `${text.slice(0, 39)}…` : text}\``).join(', ');
  const more = open.length > 5 ? ` and ${open.length - 5} more` : '';
  return [`${name} still has unfilled lines: ${shown}${more} — write what belongs there (text in parentheses alone does not count), or delete the line`];
}
