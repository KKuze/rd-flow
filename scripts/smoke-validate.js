// Smoke test for `rd-flow validate`.
//
// Like scripts/smoke-build.js we avoid needing real TLA+/Dafny binaries by
// dropping fake `tlc` / `dafny` wrappers into `.formal/tools/bin/`, which
// `resolveTool` prefers over PATH. That lets us drive the pipeline to a
// genuinely green state and assert that validation only passes when both
// the gates *and* the mapping rows hold up.
//
// Run:  node scripts/smoke-validate.js

import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync, mkdirSync, chmodSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'rd-flow.js');

let failed = 0;
function check(label, cond) {
  if (cond) console.log(`  ok   ${label}`);
  else { console.log(`  FAIL ${label}`); failed += 1; }
}

const project = mkdtempSync(path.join(tmpdir(), 'rd-flow-validate-'));
const SPEC = 'validate-spec';
const specDir = path.join(project, '.formal', 'specs', SPEC);

function run(args) {
  try { return { ok: true, status: 0, out: execSync(`node ${BIN} ${args.join(' ')}`, { cwd: project, encoding: 'utf8' }) }; }
  catch (e) { return { ok: false, status: e.status, out: e.stdout?.toString() || '', err: e.stderr?.toString() || '' }; }
}

// Fake tools that always succeed — enough for the gates to turn green.
// They print the lines rd-flow requires before it credits a pass.
const FAKE_OUTPUT = {
  tlc: 'echo "Model checking completed. No error has been found."',
  dafny: 'echo "Dafny program verifier finished with 1 verified, 0 errors"',
};
function installFakeTools() {
  const bin = path.join(project, '.formal', 'tools', 'bin');
  mkdirSync(bin, { recursive: true });
  for (const name of ['tlc', 'dafny']) {
    const wrapper = path.join(bin, name);
    writeFileSync(wrapper, `#!/usr/bin/env bash\n${FAKE_OUTPUT[name]}\nexit 0\n`);
    chmodSync(wrapper, 0o755);
  }
}

function writeMapping(rows) {
  const lines = [
    `# Spec → code mapping — ${SPEC}`,
    '',
    '| Spec artefact | Code location | Notes |',
    '| ------------- | ------------- | ----- |',
    ...rows.map(([a, c, n]) => `| \`${a}\` | \`${c}\` | ${n || ''} |`),
    '',
  ];
  writeFileSync(path.join(specDir, 'implementation', 'mapping.md'), lines.join('\n'));
}

function report() {
  return readFileSync(path.join(specDir, 'validation-report.md'), 'utf8');
}
function manifest() {
  return readFileSync(path.join(specDir, 'manifest.yaml'), 'utf8');
}

try {
  console.log(`validate smoke project: ${project}`);

  run(['init']);
  run(['spec', 'new', SPEC, '--title', 'Validate smoke', '--summary', 'covers validate']);

  // --- 1. Validation before any phase work: blocked on missing artefacts.
  console.log('# bare spec → blocked on missing artefacts');
  const r1 = run(['validate', SPEC]);
  check('command exits 0 by default', r1.ok);
  check('report written', existsSync(path.join(specDir, 'validation-report.md')));
  check('report shows blocked', /Status: \*\*blocked\*\*/.test(report()));
  check('missing tla model reported', /missing artefact: tla\/model\.tla/.test(report()));
  check('missing mapping reported', /missing artefact: implementation\/mapping\.md/.test(report()));
  check('phase did not advance', !/current_phase: validate/.test(manifest()));

  // --- 2. Scaffolded but unchecked: gates block.
  console.log('# scaffolded, unchecked → gates block');
  run(['tla', 'scaffold', SPEC]);
  // Gates are closed (nothing checked yet); force past them to reach validate.
  run(['dafny', 'scaffold', SPEC, '--force']);
  run(['impl', 'scaffold', SPEC, '--force']);
  run(['validate', SPEC]);
  check('tla gate reported', /TLA\+ check is 'pending'/.test(report()));
  check('dafny gate reported', /Dafny verification is 'pending'/.test(report()));
  check('optional build noted, not blocking', /Dafny build not run \(optional phase\)/.test(report()));

  // --- 3. Template mapping rows are placeholders → blocked.
  console.log('# template mapping placeholders → blocked');
  check('unfilled code column reported', /code location for .* is unfilled/.test(report()));

  // --- 4. Green gates, real mapping → passes.
  console.log('# green gates + real mapping → passed');
  installFakeTools();
  run(['tla', 'check', SPEC]);
  run(['dafny', 'verify', SPEC]);
  mkdirSync(path.join(project, 'src'), { recursive: true });
  writeFileSync(path.join(project, 'src', 'ledger.js'), 'export function step() {\n  return 1;\n}\n');
  writeMapping([
    ['tla/model.tla::Inv', 'src/ledger.js:1', 'invariant realised by step()'],
    ['dafny/spec.dfy::Step', 'src/ledger.js', 'whole-file reference'],
  ]);
  const r4 = run(['validate', SPEC]);
  check('validate exits 0', r4.ok);
  check('report shows passed', /Status: \*\*passed\*\*/.test(report()));
  check('no blockers listed', /## Blockers\n- \(none\)/.test(report()));
  check('mapping table rendered', /\| `tla\/model\.tla::Inv` \| `src\/ledger\.js:1` \| ok \| ok \|/.test(report()));
  check('phase advanced to validate', /current_phase: validate/.test(manifest()));
  check('manifest blockers empty', /blockers: \[\]/.test(manifest()));
  check('manifest validation check recorded', /validation:\n    status: passed/.test(manifest()));

  // --- 5. --json emits the structured result.
  console.log('# --json');
  const r5 = run(['validate', SPEC, '--json']);
  const parsed = JSON.parse(r5.out);
  check('json parses', parsed.status === 'passed');
  check('json carries rows', Array.isArray(parsed.rows) && parsed.rows.length === 2);
  check('json carries blockers array', Array.isArray(parsed.blockers) && parsed.blockers.length === 0);

  // --- 6. Broken code reference → blocked.
  console.log('# broken code reference → blocked');
  writeMapping([
    ['tla/model.tla::Inv', 'src/ledger.js:900', 'line past EOF'],
    ['dafny/spec.dfy::Step', 'src/does-not-exist.js', 'missing file'],
  ]);
  run(['validate', SPEC]);
  check('past-EOF line reported', /points past end of file/.test(report()));
  check('missing file reported', /code location 'src\/does-not-exist\.js' does not exist/.test(report()));
  check('manifest carries blockers', /blockers:\n  - /.test(manifest()));

  // --- 7. Unknown symbol in a spec artefact → blocked.
  console.log('# unknown spec symbol → blocked');
  writeMapping([['tla/model.tla::NoSuchOperator', 'src/ledger.js:1', '']]);
  run(['validate', SPEC]);
  check('unknown symbol reported', /symbol 'NoSuchOperator' not found in tla\/model\.tla/.test(report()));

  // --- 8. --strict turns a blocked result into a non-zero exit.
  console.log('# --strict');
  const r8 = run(['validate', SPEC, '--strict']);
  check('strict exits non-zero when blocked', !r8.ok && r8.status === 1);

  // --- 9. Path escape is rejected.
  console.log('# spec artefact escaping the spec dir → blocked');
  writeMapping([['../../../etc/passwd', 'src/ledger.js:1', '']]);
  run(['validate', SPEC]);
  check('escape reported', /escapes the spec directory/.test(report()));

  // --- 10. Editing a checked artefact makes its check stale.
  console.log('# stale check → blocked');
  writeMapping([['tla/model.tla::Inv', 'src/ledger.js:1', '']]);
  const model = path.join(specDir, 'tla', 'model.tla');
  writeFileSync(model, readFileSync(model, 'utf8') + '\n\\* edited after check\n');
  run(['validate', SPEC]);
  check('staleness reported', /TLA\+ check is stale/.test(report()));

  // --- 10b. Touching mtime without changing content is NOT staleness.
  console.log('# mtime-only change → still fresh');
  run(['tla', 'check', SPEC]);
  const future = new Date(Date.now() + 60_000);
  utimesSync(model, future, future);
  run(['validate', SPEC, '--no-advance']);
  check('mtime bump does not block', /Status: \*\*passed\*\*/.test(report()));

  // --- 11. --no-advance leaves current_phase alone.
  console.log('# --no-advance');
  run(['advance', SPEC, 'implement']);
  const r11 = run(['validate', SPEC, '--no-advance']);
  check('validate exits 0', r11.ok);
  check('report shows passed', /Status: \*\*passed\*\*/.test(report()));
  check('phase left at implement', /current_phase: implement/.test(manifest()));

  console.log('');
  if (failed === 0) console.log('SMOKE-VALIDATE OK');
  else {
    console.log(`SMOKE-VALIDATE FAILED — ${failed} check(s) failed`);
    process.exitCode = 1;
  }
} finally {
  rmSync(project, { recursive: true, force: true });
}
