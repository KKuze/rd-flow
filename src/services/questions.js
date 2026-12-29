// Questions about ambiguous requirements.
//
// Where the request can be read in more than one way, the author records a
// question instead of picking a reading. An open question closes every gate
// from `dafny-refine` on (integrity.js), also for --force, and blocks
// validation; the TLA+ phases stay open, because modelling is a good way to
// find more questions. An answer makes earlier TLA+ results stale; withdrawing
// does not, since nothing was decided.
//
// Every question needs an example: a concrete sequence of operations whose
// outcome depends on the answer. The person asked can judge an example
// without reading the model.
//
// What this cannot do: notice a question nobody asked, or tell whether the
// recorded answer really came from a person. Both are up to the author.
//
// Questions live in manifest.questions and are never deleted. A settled one
// stays as it is; a change of mind is a new question.

import { readManifest, updateManifest } from './status.js';

export function add(projectRoot, name, { question, example, options, recommended } = {}) {
  const q = {
    id: null,
    question: text(question, 'question'),
    example: text(example, 'example'),
    options: (options ?? []).map((o) => text(o, 'option')),
    recommended: recommended ?? null,
    status: 'open',
    asked_at: new Date().toISOString(),
  };
  if (new Set(q.options).size < 2) {
    throw new Error('a question needs at least two different options: if only one reading is possible, there is nothing to ask');
  }
  if (q.recommended !== null && !(Number.isInteger(q.recommended) && q.recommended >= 1 && q.recommended <= q.options.length)) {
    throw new Error(`recommended must be the number of an option (1-${q.options.length})`);
  }
  updateManifest(projectRoot, name, (m) => {
    q.id = `Q${m.questions.length + 1}`;
    m.questions.push(q);
    m.next_action = waiting(m);
  });
  return q;
}

export function list(projectRoot, name) {
  const m = readManifest(projectRoot, name);
  if (!m) throw new Error(`spec '${name}' not found`);
  return { spec: name, open: m.questions.filter((q) => q.status === 'open').length, questions: m.questions };
}

export function answer(projectRoot, name, id, { answer: given, by } = {}) {
  return settle(projectRoot, name, id, {
    status: 'answered', answer: text(given, 'answer'), answered_by: text(by, 'by (who answered)'),
  });
}

export function withdraw(projectRoot, name, id, { reason } = {}) {
  return settle(projectRoot, name, id, { status: 'withdrawn', reason: text(reason, 'reason') });
}

function settle(projectRoot, name, id, fields) {
  let settled;
  updateManifest(projectRoot, name, (m) => {
    settled = m.questions.find((q) => q.id === id);
    if (!settled) throw new Error(`spec '${name}' has no question '${id}'`);
    if (settled.status !== 'open') {
      throw new Error(`${id} is already ${settled.status}; if that no longer holds, add a new question`);
    }
    Object.assign(settled, fields, { settled_at: new Date().toISOString() });
    m.next_action = m.questions.some((q) => q.status === 'open')
      ? waiting(m)
      : 'All questions are settled. Write each answer into requirements.md, citing its id (e.g. Q1), update the model, then run `rd-flow tla check`.';
  });
  return settled;
}

function waiting(m) {
  const ids = m.questions.filter((q) => q.status === 'open').map((q) => q.id);
  return `Get an answer from the person who owns the requirements: ${ids.join(', ')} (see \`rd-flow question list ${m.spec}\`).`;
}

function text(value, what) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`question: missing ${what}`);
  return value.trim();
}
