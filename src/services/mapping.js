// implementation/mapping.md: which code realises which part of the spec, and
// what both looked like when the spec was closed.
//
// Whether code still realises a spec is a judgement rd-flow cannot make, so
// closing a spec records a hash of everything that judgement was about: every
// file mapping.md cites, the requirements, the model and the Dafny sources.
// Any difference afterwards — a file edited, added, dropped or renamed —
// counts as a change someone has to confirm (`validate --accept-code`).

import fs from 'node:fs';
import path from 'node:path';
import { projectPaths, specPaths } from './paths.js';
import { exists, readFile } from '../utils/fs.js';
import { withoutComments } from '../contract/source.js';
import { stripTlaComments } from '../contract/config.js';
import { dafnySources, hashFiles, tlaSources } from './integrity.js';
import { contractOperations, GENERATED } from './contract.js';

// A mapping cell that has not been filled in yet: the template's
// `(file:lineno)`, an empty cell, a dash, or an explicit TODO marker.
const PLACEHOLDER_RE = /^$|^\(.*\)$|^-+$|^(tbd|todo|n\/a|none|pending)$/i;

// → { rows, problems }; every row gets artefactStatus / codeStatus, and
// codeFile once its code location resolves.
export function readMapping(projectRoot, name) {
  const p = specPaths(projectRoot, name);
  if (!exists(p.implementation.mapping)) return { rows: [], problems: [] };

  const rows = parseMappingTable(readFile(p.implementation.mapping));
  if (!rows.length) return { rows, problems: ['mapping.md has no rows — nothing links the spec to code'] };

  const problems = [];
  for (const row of rows) {
    const where = `mapping.md:${row.line}`;

    if (PLACEHOLDER_RE.test(row.artefact)) {
      row.artefactStatus = 'unfilled';
      problems.push(`${where}: spec artefact column is unfilled`);
    } else {
      const r = resolveArtefactRef(p, row.artefact);
      row.artefactStatus = r.ok ? 'ok' : 'broken';
      if (!r.ok) problems.push(`${where}: ${r.reason}`);
    }

    if (PLACEHOLDER_RE.test(row.code)) {
      row.codeStatus = 'unfilled';
      problems.push(`${where}: code location for \`${row.artefact}\` is unfilled`);
    } else {
      const r = resolveCodeRef(projectRoot, p, row.code);
      row.codeStatus = r.ok ? 'ok' : 'broken';
      if (r.ok) row.codeFile = r.file;
      if (!r.ok) problems.push(`${where}: ${r.reason}`);
    }
  }

  const mapped = new Set(rows.map((r) => splitRef(r.artefact)).filter(([file]) => /^dafny\/.*\.dfy$/.test(file)).map(([, symbol]) => symbol));
  for (const op of contractOperations(p)) {
    if (!mapped.has(op)) problems.push(`mapping.md has no row for \`dafny/spec.dfy::${op}\`, an operation of the contract`);
  }
  return { rows, problems };
}

// What closing the spec confirms: { code: { file: hash }, spec: { file: hash } }.
export function closingHashes(projectRoot, name, rows) {
  const p = specPaths(projectRoot, name);
  const hashes = (files) => Object.fromEntries(files.map((f) => [f, hashFiles([path.resolve(projectRoot, f)], projectRoot)]));
  const relative = (abs) => path.relative(projectRoot, abs).split(path.sep).join('/');
  // The generated files follow from the model; a new rd-flow may word them
  // differently without anything having changed.
  const authored = dafnySources(p).filter((f) => !GENERATED.includes(path.relative(p.dafny.dir, f)));
  return {
    code: hashes([...new Set(rows.map((r) => r.codeFile).filter(Boolean))].sort()),
    spec: hashes([p.requirements, ...tlaSources(p), ...authored].map(relative)),
  };
}

// → [{ file, what }]: how things differ from when the spec was closed.
// Empty for a spec that never was.
export function changedSinceClosed(projectRoot, name, manifest, rows = readMapping(projectRoot, name).rows) {
  const { code_hashes: code, spec_hashes: spec } = manifest?.checks?.validation ?? {};
  if (!code) return [];
  const now = closingHashes(projectRoot, name, rows);
  return [
    ...differences(code, now.code, 'is mapped now but was not', 'is no longer mapped but was'),
    // Closed by an rd-flow that recorded only the code.
    ...(spec ? differences(spec, now.spec, 'is there now but was not', 'is gone but was there') : [{ file: 'the specification itself', what: 'was not recorded' }]),
  ];
}

function differences(then, now, added, removed) {
  return [...new Set([...Object.keys(then), ...Object.keys(now)])].sort().flatMap((file) => {
    if (then[file] === now[file]) return [];
    if (!(file in then)) return [{ file, what: added }];
    return [{ file, what: file in now ? 'changed' : removed }];
  });
}

// ---------------- reference resolution ----------------

// `tla/model.tla::Inv` → a file inside the spec dir, plus an optional symbol
// that must actually appear in it, outside comments.
function resolveArtefactRef(p, ref) {
  const [relPath, symbol] = splitRef(ref);
  const abs = path.resolve(p.root, relPath);
  if (!isInside(p.root, abs)) {
    return { ok: false, reason: `spec artefact '${ref}' escapes the spec directory` };
  }
  if (!exists(abs) || !fs.statSync(abs).isFile()) {
    return { ok: false, reason: `spec artefact '${relPath}' does not exist` };
  }
  if (symbol) {
    const text = readFile(abs);
    const body = /\.(tla|cfg)$/.test(abs) ? stripTlaComments(text) : abs.endsWith('.dfy') ? withoutComments(text) : text;
    if (!new RegExp(`\\b${escapeRe(symbol)}\\b`).test(body)) {
      return { ok: false, reason: `symbol '${symbol}' not found in ${relPath}` };
    }
  }
  return { ok: true };
}

// `src/ledger.js:42` or `src/ledger.js::deposit` → a file relative to the
// project root, plus the place in it. A file alone is not enough: any file
// would do. The line must have something on it, the symbol must occur. It has
// to be code of this project, so not a specification pointing at itself or at
// another one; this spec's compiled Dafny output counts.
//
// Whether the place has anything to do with the spec is not checked here.
function resolveCodeRef(projectRoot, p, ref) {
  const [beforeSymbol, symbol] = splitRef(ref);
  const m = symbol === null && /^(.*?):(\d+)$/.exec(ref);
  const relPath = m ? m[1] : beforeSymbol;
  const abs = path.resolve(projectRoot, relPath);
  if (!isInside(projectRoot, abs)) return { ok: false, reason: `code location '${relPath}' is outside the project` };
  if (isInside(projectPaths(projectRoot).specs, abs) && !isInside(p.dafny.outDir, abs)) {
    return { ok: false, reason: `code location '${relPath}' is part of ${isInside(p.root, abs) ? 'the' : 'another'} specification, not code that realises it` };
  }
  if (!exists(abs) || !fs.statSync(abs).isFile()) {
    return { ok: false, reason: `code location '${relPath}' does not exist` };
  }
  if (m) {
    const lines = readFile(abs).split(/\r?\n/);
    const line = Number(m[2]);
    if (line < 1 || line > lines.length) {
      return { ok: false, reason: `code location '${ref}' points past end of file (${lines.length} lines)` };
    }
    if (!/[\p{L}\p{N}]/u.test(lines[line - 1])) return { ok: false, reason: `code location '${ref}' points at a line with nothing on it` };
  } else if (!symbol) {
    return { ok: false, reason: `code location '${ref}' names a whole file — say where in it, as \`${relPath}:<line>\` or \`${relPath}::<symbol>\`` };
  } else if (!new RegExp(`(?<![\\p{L}\\p{N}_$])${escapeRe(symbol)}(?![\\p{L}\\p{N}_$])`, 'u').test(readFile(abs))) {
    return { ok: false, reason: `symbol '${symbol}' not found in ${relPath}` };
  }
  // Normalised, so `./src/a.js:1` and `src/a.js:3` are the same file.
  return { ok: true, file: path.relative(projectRoot, abs).split(path.sep).join('/') };
}

function splitRef(ref) {
  const i = ref.indexOf('::');
  if (i < 0) return [ref, null];
  return [ref.slice(0, i), ref.slice(i + 2)];
}

function isInside(root, candidate) {
  const rel = path.relative(root, candidate);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ---------------- markdown table parsing ----------------
// Deliberately minimal: enough for the shape templates/implementation/
// mapping.md defines. Rows before the first `---` separator are headers.

export function parseMappingTable(md) {
  const rows = [];
  const lines = md.split(/\r?\n/);
  let seenSeparator = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw.startsWith('|')) continue;
    const cells = splitRow(raw);
    if (isSeparator(cells)) {
      seenSeparator = true;
      continue;
    }
    if (!seenSeparator) continue; // header row
    rows.push({
      line: i + 1,
      artefact: unquote(cells[0] ?? ''),
      code: unquote(cells[1] ?? ''),
      notes: (cells[2] ?? '').trim(),
    });
  }
  return rows;
}

function splitRow(raw) {
  return raw
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function isSeparator(cells) {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function unquote(cell) {
  return cell.trim().replace(/^`+/, '').replace(/`+$/, '').trim();
}
