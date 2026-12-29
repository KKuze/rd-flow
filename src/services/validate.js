// Validation phase: closes the loop on a spec.
//
// Everything the validate skill previously did by eye — walk `mapping.md`,
// confirm each cited code location still exists, confirm the spec artefact it
// points at is in a passed/verified state, notice checks that pre-date the
// artefacts they checked (via input hashes, see integrity.js) — is
// mechanical. So it lives here, and the skill reads the report instead of
// re-deriving it. What mapping.md must look like: see mapping.js.
//
// The output is a *findings list*. Blockers land on `manifest.blockers`; the
// spec only advances to `validate` when that list is empty. Per
// rules/validation.md we never silently close a spec.
//
// This is the only way into the `validate` phase. Closing a spec records what
// code and spec looked like; a later change to either blocks until someone
// confirms that they still belong together (`acceptCode`).

import path from 'node:path';
import { specPaths } from './paths.js';
import { exists, readFile, writeFileSafe } from '../utils/fs.js';
import { readManifest, updateManifest } from './status.js';
import { freshness, openQuestions, PASSING } from './integrity.js';
import { changedSinceClosed, closingHashes, readMapping } from './mapping.js';
import { placeholderProblems } from './placeholders.js';

export function runValidate(projectRoot, name, { advance = true, acceptCode = false } = {}) {
  if (acceptCode && !advance) {
    throw new Error('validate: --accept-code closes the spec, so it cannot be combined with --no-advance');
  }
  const p = specPaths(projectRoot, name);
  if (!exists(p.root)) throw new Error(`spec '${name}' not found`);

  const manifest = readManifest(projectRoot, name);
  if (!manifest) throw new Error(`spec '${name}' has no manifest.yaml`);

  const findings = [];
  findings.push(...checkArtefacts(p));
  findings.push(...checkFilledIn(projectRoot, p));
  const { rows, problems } = readMapping(projectRoot, name);
  findings.push(...checkGates(projectRoot, manifest, buildsUsed(p, projectRoot, rows)));
  findings.push(...checkQuestions(p, manifest));
  findings.push(...problems.map(blocker));
  // Taken before the verdict: an edit from here on counts as a later change.
  const hashes = closingHashes(projectRoot, name, rows);
  if (!acceptCode) findings.push(...checkUnchanged(projectRoot, name, manifest, rows));

  const blockers = findings.filter((f) => f.level === 'blocker').map((f) => f.message);
  const notes = findings.filter((f) => f.level === 'note').map((f) => f.message);
  const status = blockers.length ? 'blocked' : 'passed';
  const stamp = new Date().toISOString();
  const summary = blockers.length
    ? `${blockers.length} blocker(s) across ${rows.length} mapping row(s)`
    : `${rows.length} mapping row(s) verified`;

  writeFileSafe(
    p.validationReport,
    renderValidationReport({ name, status, summary, stamp, rows, blockers, notes, overrides: manifest.overrides }),
    { overwrite: true },
  );

  updateManifest(projectRoot, name, (m) => {
    m.artifacts.validation = status === 'passed' ? 'passed' : 'blocked';
    // Only closing the spec moves the reference point: a blocked run or a
    // --no-advance progress read must not make a change look confirmed.
    const { code_hashes: code, spec_hashes: spec } = status === 'passed' && advance
      ? { code_hashes: hashes.code, spec_hashes: hashes.spec }
      : m.checks.validation;
    m.checks.validation = { status, last_run: stamp, summary, ...(code && { code_hashes: code }), ...(spec && { spec_hashes: spec }) };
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
    ['dafny/model.dfy', p.dafny.model],
    ['dafny/contract.dfy', p.dafny.contract],
    ['implementation/plan.md', p.implementation.plan],
    ['implementation/mapping.md', p.implementation.mapping],
  ];
  return required
    .filter(([, file]) => !exists(file))
    .map(([label]) => blocker(`missing artefact: ${label}`));
}

// A document nobody wrote is as good as missing. See placeholders.js for what
// this can tell.
function checkFilledIn(projectRoot, p) {
  return [
    ['brief.md', p.brief],
    ['requirements.md', p.requirements],
    ['implementation/plan.md', p.implementation.plan],
  ].filter(([, file]) => exists(file)).flatMap(([name, file]) => placeholderProblems(projectRoot, file, name).map(blocker));
}

// The mechanical gates, evaluated against integrity.freshness(): a check
// counts only if its verdict is passing *and* its inputs and the tools that
// gave it are still the same. `skipped` / `error` / `timeout` never count —
// per docs/workflow.md they mean "phase incomplete".
// `used`: the targets whose build output the mapping cites.
export function checkGates(projectRoot, m, used = []) {
  const out = [];
  const fr = freshness(projectRoot, m.spec, m);
  const required = [
    ['tla', 'TLA+ check', `rd-flow tla check ${m.spec}`],
    ['dafny', 'Dafny verification', `rd-flow dafny verify ${m.spec}`],
  ];
  for (const [key, label, command] of required) {
    const f = fr[key];
    if (!f.passing) {
      out.push(blocker(`${label} is '${f.status}' (expected '${PASSING[key]}') — run \`${command}\``));
    } else if (f.stale) {
      out.push(blocker(`${label} is stale (${f.why}) — re-run \`${command}\``));
    }
  }

  // `dafny build` is optional: what became of it matters only where its output
  // is the code. Then it has to be the output of the last build, made from
  // the sources as they are now.
  const build = fr.dafny_build;
  const target = m.checks?.dafny_build?.target;
  const state = build.passing && build.stale ? `is stale (${build.why})` : `is '${build.status}'`;
  for (const u of used) {
    const command = `rd-flow dafny build ${m.spec} --target ${u}`;
    if (target && u !== target) {
      out.push(blocker(`mapping.md cites the build output for '${u}', but the last build was for '${target}' — re-run \`${command}\``));
    } else if (!build.passing || build.stale) {
      out.push(blocker(`mapping.md cites the build output for '${u}', but that build ${state} — run \`${command}\``));
    }
  }
  if (!used.length) {
    out.push(note(build.status === 'pending' ? 'Dafny build not run (optional phase)'
      : !build.passing || build.stale ? `Dafny build for '${target}' ${state}; no row of mapping.md cites its output`
        : `No row of mapping.md cites the output of the Dafny build for '${target}'`));
  }
  return out;
}

// Targets under dafny/out/ that the code column points into.
function buildsUsed(p, projectRoot, rows) {
  const out = path.relative(projectRoot, p.dafny.outDir).split(path.sep).join('/') + '/';
  return [...new Set(rows.filter((r) => r.codeFile?.startsWith(out)).map((r) => r.codeFile.slice(out.length).split('/')[0]))].sort();
}

// Every question settled, and every answer carried into the requirements.
// Citing the id is as far as this can check: whether the text says what the
// answer said is a judgement.
function checkQuestions(p, m) {
  const out = openQuestions(m).map((id) => blocker(`${id} is waiting for an answer — see \`rd-flow question list ${m.spec}\``));
  const requirements = exists(p.requirements) ? readFile(p.requirements) : '';
  for (const q of m.questions) {
    if (q.status === 'answered' && !new RegExp(`\\b${q.id}\\b`).test(requirements)) {
      out.push(blocker(`requirements.md does not cite ${q.id} — write its answer there, with the id`));
    }
    if (q.status === 'withdrawn') out.push(note(`${q.id} was withdrawn without an answer: ${q.reason}`));
  }
  if (!m.questions.length) out.push(note('No question was asked about the requirements; rd-flow cannot tell whether one was missed'));
  return out;
}

function checkUnchanged(projectRoot, name, manifest, rows) {
  return changedSinceClosed(projectRoot, name, manifest, rows).map(({ file, what }) => {
    const citing = rows.filter((r) => r.codeFile === file);
    for (const r of citing) r.codeStatus = 'changed';
    const where = citing.length ? ` (mapping.md:${citing.map((r) => r.line).join(', ')})` : '';
    return blocker(
      `${file} ${what === 'changed' ? 'changed since the spec was closed' : `${what} when the spec was closed`}${where} — ` +
      `check that spec and code still belong together, then run \`rd-flow validate ${name} --accept-code\``,
    );
  });
}

// ---------------- findings + report ----------------

function blocker(message) {
  return { level: 'blocker', message };
}

function note(message) {
  return { level: 'note', message };
}

function renderValidationReport({ name, status, summary, stamp, rows, blockers, notes, overrides }) {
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

  if (overrides.length) {
    lines.push('', '## Gate overrides', 'Steps that were forced past a closed gate:');
    for (const o of overrides) lines.push(`- ${o}`);
  }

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
