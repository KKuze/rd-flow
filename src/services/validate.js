// Validation phase: closes the loop on a spec.
//
// Everything the validate skill previously did by eye — walk `mapping.md`,
// confirm each cited code location still exists, confirm the spec artefact it
// points at is in a passed/verified state, notice checks that pre-date the
// artefacts they checked — is mechanical. So it lives here, and the skill
// reads the report instead of re-deriving it.
//
// The output is a *findings list*. Blockers land on `manifest.blockers`; the
// spec only advances to `validate` when that list is empty. Per
// rules/validation.md we never silently close a spec.

import fs from 'node:fs';
import path from 'node:path';
import { specPaths } from './paths.js';
import { exists, readFile, writeFileSafe } from '../utils/fs.js';
import { readManifest, updateManifest } from './status.js';

// A mapping cell that has not been filled in yet: the template's
// `(file:lineno)`, an empty cell, a dash, or an explicit TODO marker.
const PLACEHOLDER_RE = /^$|^\(.*\)$|^-+$|^(tbd|todo|n\/a|none|pending)$/i;

export function runValidate(projectRoot, name, { advance = true } = {}) {
  const p = specPaths(projectRoot, name);
  if (!exists(p.root)) throw new Error(`spec '${name}' not found`);

  const manifest = readManifest(projectRoot, name);
  if (!manifest) throw new Error(`spec '${name}' has no manifest.yaml`);

  const findings = [];
  findings.push(...checkArtefacts(p));
  findings.push(...checkGates(manifest));
  findings.push(...checkFreshness(p, manifest));
  const { rows, findings: mappingFindings } = checkMapping(projectRoot, p);
  findings.push(...mappingFindings);

  const blockers = findings.filter((f) => f.level === 'blocker').map((f) => f.message);
  const notes = findings.filter((f) => f.level === 'note').map((f) => f.message);
  const status = blockers.length ? 'blocked' : 'passed';
  const stamp = new Date().toISOString();
  const summary = blockers.length
    ? `${blockers.length} blocker(s) across ${rows.length} mapping row(s)`
    : `${rows.length} mapping row(s) verified`;

  writeFileSafe(
    p.validationReport,
    renderValidationReport({ name, status, summary, stamp, rows, blockers, notes }),
    { overwrite: true },
  );

  updateManifest(projectRoot, name, (m) => {
    m.artifacts.validation = status === 'passed' ? 'passed' : 'blocked';
    m.checks.validation = { status, last_run: stamp, summary };
    m.blockers = blockers;
    if (status === 'passed') {
      if (advance) m.current_phase = 'validate';
      m.next_action = 'Spec closed. Append a one-line summary to `.formal/steering/` if useful.';
    } else {
      m.next_action = `Resolve ${blockers.length} validation blocker(s); see ${path.relative(projectRoot, p.validationReport)}`;
    }
  });

  return { status, summary, blockers, notes, rows, report: p.validationReport };
}

// ---------------- individual check families ----------------

// Every phase before `validate` must have left its artefact behind.
function checkArtefacts(p) {
  const required = [
    ['brief.md', p.brief],
    ['requirements.md', p.requirements],
    ['tla/model.tla', p.tla.model],
    ['tla/model.cfg', p.tla.cfg],
    ['dafny/spec.dfy', p.dafny.spec],
    ['implementation/plan.md', p.implementation.plan],
    ['implementation/mapping.md', p.implementation.mapping],
  ];
  return required
    .filter(([, file]) => !exists(file))
    .map(([label]) => blocker(`missing artefact: ${label}`));
}

// The mechanical gates. A `skipped` check means the tool was not installed —
// per docs/workflow.md that is "phase incomplete", not "phase passed".
function checkGates(m) {
  const out = [];
  const tla = m.checks?.tla?.status ?? 'pending';
  if (tla !== 'passed') {
    out.push(blocker(`TLA+ check is '${tla}' (expected 'passed') — run \`rd-flow tla check ${m.spec}\``));
  }
  const dafny = m.checks?.dafny?.status ?? 'pending';
  if (dafny !== 'verified') {
    out.push(blocker(`Dafny verification is '${dafny}' (expected 'verified') — run \`rd-flow dafny verify ${m.spec}\``));
  }
  // `dafny build` is optional, so only a hard failure counts against us.
  const build = m.checks?.dafny_build?.status ?? 'pending';
  if (build === 'failed') {
    out.push(blocker(`Dafny build failed for target '${m.checks.dafny_build.target}' — fix or re-run without building`));
  } else if (build === 'skipped' || build === 'pending') {
    out.push(note('Dafny build not run (optional phase)'));
  }
  return out;
}

// A check that pre-dates the artefact it checked proves nothing.
function checkFreshness(p, m) {
  const out = [];
  const pairs = [
    ['TLA+ check', m.checks?.tla?.last_run, [p.tla.model, p.tla.cfg], `rd-flow tla check ${m.spec}`],
    ['Dafny verification', m.checks?.dafny?.last_run, [p.dafny.spec], `rd-flow dafny verify ${m.spec}`],
  ];
  for (const [label, lastRun, files, command] of pairs) {
    const ran = lastRun ? Date.parse(lastRun) : NaN;
    if (Number.isNaN(ran)) continue; // no run yet — already reported by checkGates
    for (const file of files) {
      if (!exists(file)) continue;
      if (fs.statSync(file).mtimeMs > ran) {
        out.push(blocker(`${label} pre-dates ${path.basename(file)} — re-run \`${command}\``));
      }
    }
  }
  return out;
}

// Walk mapping.md top-to-bottom, resolving both ends of every row.
function checkMapping(projectRoot, p) {
  if (!exists(p.implementation.mapping)) return { rows: [], findings: [] };

  const rows = parseMappingTable(readFile(p.implementation.mapping));
  const findings = [];
  if (!rows.length) {
    findings.push(blocker('mapping.md has no rows — nothing links the spec to code'));
    return { rows, findings };
  }

  for (const row of rows) {
    const where = `mapping.md:${row.line}`;

    if (PLACEHOLDER_RE.test(row.artefact)) {
      row.artefactStatus = 'unfilled';
      findings.push(blocker(`${where}: spec artefact column is unfilled`));
    } else {
      const r = resolveArtefactRef(p, row.artefact);
      row.artefactStatus = r.ok ? 'ok' : 'broken';
      if (!r.ok) findings.push(blocker(`${where}: ${r.reason}`));
    }

    if (PLACEHOLDER_RE.test(row.code)) {
      row.codeStatus = 'unfilled';
      findings.push(blocker(`${where}: code location for \`${row.artefact}\` is unfilled`));
    } else {
      const r = resolveCodeRef(projectRoot, row.code);
      row.codeStatus = r.ok ? 'ok' : 'broken';
      if (!r.ok) findings.push(blocker(`${where}: ${r.reason}`));
    }
  }

  return { rows, findings };
}

// ---------------- reference resolution ----------------

// `tla/model.tla::Inv` → a file inside the spec dir, plus an optional symbol
// that must actually appear in it.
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
    const body = readFile(abs);
    if (!new RegExp(`\\b${escapeRe(symbol)}\\b`).test(body)) {
      return { ok: false, reason: `symbol '${symbol}' not found in ${relPath}` };
    }
  }
  return { ok: true };
}

// `src/ledger.js:42` → a file relative to the project root, plus an optional
// line number that must be within the file.
function resolveCodeRef(projectRoot, ref) {
  const m = /^(.*?):(\d+)$/.exec(ref);
  const relPath = m ? m[1] : ref;
  const line = m ? Number(m[2]) : null;
  const abs = path.resolve(projectRoot, relPath);
  if (!exists(abs) || !fs.statSync(abs).isFile()) {
    return { ok: false, reason: `code location '${relPath}' does not exist` };
  }
  if (line !== null) {
    const count = readFile(abs).split(/\r?\n/).length;
    if (line < 1 || line > count) {
      return { ok: false, reason: `code location '${ref}' points past end of file (${count} lines)` };
    }
  }
  return { ok: true };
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

// ---------------- findings + report ----------------

function blocker(message) {
  return { level: 'blocker', message };
}

function note(message) {
  return { level: 'note', message };
}

function renderValidationReport({ name, status, summary, stamp, rows, blockers, notes }) {
  const lines = [
    `# Validation Report — ${name}`,
    '',
    `- Status: **${status}**`,
    `- Last run: ${stamp}`,
    `- Summary: ${summary}`,
    '',
    '## Blockers',
  ];
  if (!blockers.length) lines.push('- (none)');
  else for (const b of blockers) lines.push(`- ${b}`);

  lines.push('', '## Notes');
  if (!notes.length) lines.push('- (none)');
  else for (const n of notes) lines.push(`- ${n}`);

  lines.push('', '## Mapping');
  if (!rows.length) {
    lines.push('(no rows)');
  } else {
    lines.push('| Spec artefact | Code location | Artefact | Code |');
    lines.push('| ------------- | ------------- | -------- | ---- |');
    for (const r of rows) {
      lines.push(`| \`${r.artefact}\` | \`${r.code}\` | ${r.artefactStatus} | ${r.codeStatus} |`);
    }
  }
  lines.push('');
  return lines.join('\n');
}
