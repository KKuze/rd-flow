// CLI behaviour that scripts and CI rely on: exit codes, refusal of agents
// that are not supported, what closes a spec, and what reopens the question.

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { specPaths } from '../src/services/paths.js';
import { renderTemplate } from '../src/services/templates.js';
import { dafnyVerified, fakeDafny, fakeTlc, fillIn, installFakeTools, writeCounterModel } from './helpers/fake-tools.js';

const BIN = fileURLToPath(new URL('../bin/rd-flow.js', import.meta.url));
const OPERATIONS = ['Start', 'Step', 'Reset'];

let root;
let p;

function cli(...args) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: root, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}
const write = (file, text) => fs.writeFileSync(path.join(root, file), text);
const map = (...code) => fs.writeFileSync(p.implementation.mapping,
  ['| Spec | Code |', '| --- | --- |', ...code.map((c) => `| \`tla/model.tla\` | \`${c}\` |`),
    ...OPERATIONS.map((op) => `| \`dafny/spec.dfy::${op}\` | \`${code[0]}\` |`), ''].join('\n'));
const status = () => JSON.parse(cli('status', 'a').out);
const changed = () => status().checks.validation.changed_since_closed;

function start() {
  cli('init');
  cli('spec', 'new', 'a');
  cli('tla', 'scaffold', 'a');
  writeCounterModel(p);
  installFakeTools(root);
}
function closeSpec() {
  start();
  assert.equal(cli('tla', 'check', 'a').code, 0);
  cli('dafny', 'scaffold', 'a');
  assert.equal(cli('dafny', 'verify', 'a').code, 0);
  cli('impl', 'scaffold', 'a');
  write('one.js', 'one\n');
  write('two.js', 'two\n');
  map('one.js:1', './one.js:1', 'two.js:1');
  fillIn(p);
  const r = cli('validate', 'a');
  assert.equal(r.code, 0, r.out);
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-cli-'));
  p = specPaths(root, 'a');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test('checks exit 1 on every verdict but success', () => {
  start();
  cli('dafny', 'scaffold', 'a', '--force');
  const tlc = (body) => fakeTlc(root, body);
  const dafny = (body) => { fakeTlc(root); cli('tla', 'check', 'a'); fakeDafny(root, { verify: body, build: body }); };
  const cases = [
    [tlc, 'exit 127', 'skipped', ['tla', 'check', 'a']],
    [tlc, 'exit 12', 'failed', ['tla', 'check', 'a']],
    [tlc, 'exit 150', 'error', ['tla', 'check', 'a']],
    [dafny, 'exit 127', 'skipped', ['dafny', 'verify', 'a']],
    [dafny, 'exit 4', 'failed', ['dafny', 'verify', 'a']],
    [dafny, dafnyVerified(0), 'failed', ['dafny', 'verify', 'a']],
    [dafny, 'exit 127', 'skipped', ['dafny', 'build', 'a', '--target', 'js', '--force']],
    [dafny, 'exit 3', 'failed', ['dafny', 'build', 'a', '--target', 'js', '--force']],
  ];
  for (const [install, body, status, args] of cases) {
    install(body);
    const r = cli(...args);
    assert.match(r.out, new RegExp(`status: ${status}`), args.join(' '));
    assert.equal(r.code, 1, `${args.join(' ')} → ${status}`);
  }
});

test('init refuses an unsupported agent and writes nothing', () => {
  const r = cli('init', '--agent', 'copilot');
  assert.equal(r.code, 1);
  assert.match(r.out, /unsupported agent 'copilot' \(supported: claude-code\)/);
  assert.equal(cli('init', '--agent').code, 1);
  assert.equal(cli('init', '--agent', 'constructor').code, 1);
  assert.deepEqual(fs.readdirSync(root), []);
  assert.equal(cli('init', '--agent', 'claude-code').code, 0);
  assert.ok(fs.existsSync(path.join(root, '.claude/skills/validate/SKILL.md')));
});

test('changed mapped code blocks until it is confirmed', () => {
  closeSpec();
  assert.deepEqual(changed(), []);
  write('one.js', 'edited\n');
  assert.deepEqual(changed(), ['one.js']);

  // Blocked runs must not make the change look confirmed.
  for (const args of [[], [], ['--no-advance']]) {
    const r = cli('validate', 'a', ...args);
    assert.equal(r.code, 1);
    assert.match(r.out, /one\.js changed since the spec was closed \(mapping\.md:3, 4, 6, 7, 8\)/);
    assert.doesNotMatch(r.out, /two\.js changed/);
  }
  assert.equal(cli('validate', 'a', '--accept-code', '--no-advance').code, 1);
  assert.deepEqual(changed(), ['one.js']);

  assert.equal(cli('validate', 'a', '--accept-code').code, 0);
  assert.deepEqual(changed(), []);
  assert.equal(cli('validate', 'a').code, 0);
});

test('--accept-code does not get past other blockers', () => {
  closeSpec();
  write('one.js', 'edited\n');
  fs.appendFileSync(p.tla.model, '\\* edited\n');
  assert.equal(cli('validate', 'a', '--accept-code').code, 1);
  assert.deepEqual(changed(), ['one.js', '.formal/specs/a/tla/model.tla']);
});

test('--no-advance passes without closing the spec; deleted code is reported', () => {
  closeSpec();
  assert.equal(cli('validate', 'a', '--no-advance').code, 0);
  fs.rmSync(path.join(root, 'two.js'));
  assert.match(cli('validate', 'a').out, /'two\.js' does not exist/);
});

// Each of these would let changed code or a changed spec pass as confirmed.
for (const [what, change, message] of [
  ['a mapped file is dropped', () => map('one.js:1'), /two\.js is no longer mapped/],
  ['a mapped file is added', () => map('one.js:1', 'two.js:1', 'three.js:1'), /three\.js is mapped now/],
  ['a mapped file is renamed', () => { fs.renameSync(path.join(root, 'two.js'), path.join(root, 'three.js')); map('one.js:1', 'three.js:1'); }, /two\.js is no longer mapped/],
  ['the requirements change', () => fs.appendFileSync(p.requirements, 'more\n'), /requirements\.md changed/],
  ['the Dafny code changes', () => { fs.appendFileSync(p.dafny.spec, '// more\n'); cli('dafny', 'verify', 'a'); }, /spec\.dfy changed/],
  ['the model changes', () => { fs.appendFileSync(p.tla.model, '\\* more\n'); cli('tla', 'check', 'a'); cli('dafny', 'verify', 'a'); }, /model\.tla changed/],
]) {
  test(`a closed spec needs confirming again when ${what}`, () => {
    closeSpec();
    write('three.js', 'three\n');
    assert.equal(status().closed, true);
    change();
    assert.equal(status().closed, false);
    const r = cli('validate', 'a');
    assert.equal(r.code, 1);
    assert.match(r.out, message);
    assert.equal(cli('validate', 'a', '--accept-code').code, 0);
    assert.equal(status().closed, true);
  });
}

test('only validate closes a spec; leaving the phase reopens it', () => {
  closeSpec();
  assert.equal(cli('advance', 'a', 'implement').code, 0);
  assert.equal(status().manifest.checks.validation.status, 'pending');
  const r = cli('advance', 'a', 'validate', '--force');
  assert.equal(r.code, 1);
  assert.match(r.out, /only `rd-flow validate a` closes a spec/);
  write('one.js', 'edited\n');
  assert.equal(cli('validate', 'a').code, 1);
});

test('mapping.md cannot stand in for code or leave operations out', () => {
  closeSpec();
  for (const [rows, message] of [
    ['| `dafny/spec.dfy::Step` | `one.js` |', /no row for `dafny\/spec\.dfy::Reset`/],
    ['| `tla/model.tla` | `/etc/hostname` |', /outside the project/],
    ['| `tla/model.tla` | `.formal/specs/a/dafny/spec.dfy` |', /part of the specification/],
    ['| `tla/model.tla::callers` | `one.js:1` |', /symbol 'callers' not found/], // only in a comment
    ['| `tla/model.tla` | `one.js` |', /names a whole file/],
    ['| `tla/model.tla` | `one.js::` |', /names a whole file/],
    ['| `tla/model.tla` | `one.js:2` |', /points at a line with nothing on it/],
    ['| `tla/model.tla` | `one.js:3` |', /points past end of file/],
    ['| `tla/model.tla` | `one.js::on` |', /symbol 'on' not found in one\.js/],
  ]) {
    fs.writeFileSync(p.implementation.mapping, `| Spec | Code |\n| --- | --- |\n${rows}\n`);
    assert.match(cli('validate', 'a').out, message);
  }
});

test('another specification is not code', () => {
  closeSpec();
  cli('spec', 'new', 'b');
  map('one.js:1', '.formal/specs/b/brief.md:1');
  assert.match(cli('validate', 'a').out, /part of another specification/);
});

test('a place in the code can be named by its symbol', () => {
  closeSpec();
  map('one.js::one', 'two.js::two');
  assert.equal(cli('validate', 'a').code, 0);
});

test('documents left as the template had them block', () => {
  closeSpec();
  for (const [file, name] of [[p.brief, 'brief.md'], [p.requirements, 'requirements.md'], [p.implementation.plan, 'implementation/plan.md']]) {
    const text = fs.readFileSync(file, 'utf8');
    fs.rmSync(file);
    if (file === p.implementation.plan) cli('impl', 'scaffold', 'a');
    else fs.writeFileSync(file, renderTemplate(root, name, { spec_name: 'a', title: 'a', date: '2026-01-01', summary: '(fill in)' }));
    assert.match(cli('validate', 'a', '--no-advance').out, new RegExp(`${name.replace('/', '\\/')} says nothing beyond its template`));
    fs.appendFileSync(file, '\nSomething of our own.\n');
    assert.match(cli('validate', 'a', '--no-advance').out, new RegExp(`${name.replace('/', '\\/')} still has unfilled lines`));
    fs.writeFileSync(file, text);
  }
  assert.equal(cli('validate', 'a').code, 0);
});

test('switches take no value, and unknown options are refused', () => {
  closeSpec();
  write('one.js', 'edited\n');
  assert.match(cli('validate', 'a', '--accept-code', 'false').out, /--accept-code takes no value/);
  assert.match(cli('advance', 'a', 'implement', '--force', 'false').out, /--force takes no value/);
  assert.match(cli('validate', 'a', '--no-advence').out, /unknown option: --no-advence/);
  assert.deepEqual(changed(), ['one.js']);
});

test('a command line that is not understood changes nothing', () => {
  start();
  for (const [args, expected] of [
    [['tla', 'check', 'a', '--timeout'], /tla check: --timeout needs a value/],
    [['tla', 'check', 'a', '--timeout='], /--timeout needs a value/],
    [['tla', 'check', 'a', '--timeout', 'soon'], /--timeout must be a positive number/],
    [['tla', 'check', 'a', '--force'], /unknown option: --force \(it takes --timeout\)/],
    [['tla', 'check', 'a', '-t'], /unknown option: -t/],
    [['tla', 'check', 'a', 'b'], /unexpected argument 'b'/],
    [['tla', 'check'], /tla check: missing <name>/],
    [['tla'], /tla: missing subcommand \(one of: scaffold \| check\)/],
    [['tla', 'chek', 'a'], /unknown subcommand: tla chek/],
    [['spec', 'list', 'a'], /unexpected argument 'a'/],
    [['spec', 'new', 'b', '--title', '--summary', 'x'], /--title needs a value \(if it is '--summary', write --title=--summary\)/],
    [['spec', 'new', 'b', '--title', 'x', '--title', 'y'], /--title is given twice/],
    [['tools', 'uninstall', '--tool'], /--tool needs a value/],
    [['dafny', 'scaffold', 'a', '--force=no'], /--force takes no value/],
    [['frob'], /unknown command: frob/],
  ]) {
    const r = cli(...args);
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.out, expected);
  }
  assert.equal(status().manifest.checks.tla.status, 'pending');
  assert.equal(cli('spec', 'list').out, 'a\n');
});

test('options may come first, as --option=value, and with a value that starts with --', () => {
  start();
  assert.equal(cli('tla', 'check', '--timeout=60', 'a').code, 0);
  assert.equal(cli('spec', 'new', 'b', '--title=--force = yes').code, 0);
  assert.match(fs.readFileSync(specPaths(root, 'b').brief, 'utf8'), /--force = yes/);
  assert.match(cli('tla', 'check', '--help').out, /Usage:/);
});

test('status lists what it can read and exits 1 for what it cannot', () => {
  start();
  cli('spec', 'new', 'b');
  fs.writeFileSync(p.manifestYaml, 'schema_version: 99\n');
  const r = cli('status');
  assert.equal(r.code, 1);
  assert.match(r.out, /"name": "b"/);
  assert.match(r.out, /a: .*newer/);
});

test('a template edited in the project is the one that is used', () => {
  start();
  write('.formal/settings/templates/brief.md', '# Ours: {{title}}\n\n{{summary}}\n\n- Owner:\n');
  cli('spec', 'new', 'b', '--title', 'T', '--summary', 'S');
  const brief = specPaths(root, 'b').brief;
  assert.equal(fs.readFileSync(brief, 'utf8'), '# Ours: T\n\nS\n\n- Owner:\n');
  assert.match(cli('validate', 'b').out, /brief\.md still has unfilled lines: 5 `- Owner:`/);
  fs.rmSync(path.join(root, '.formal/settings'), { recursive: true });
  assert.equal(cli('spec', 'new', 'c').code, 0);
});

test('init names the files it kept that are not this version\'s', () => {
  cli('init');
  const config = () => JSON.parse(fs.readFileSync(path.join(root, '.formal/config.json'), 'utf8'));
  const { rd_flow_version: now } = config();
  assert.doesNotMatch(cli('init').out, /differ/);
  // As an older rd-flow would have left it.
  write('.formal/config.json', JSON.stringify({ ...config(), rd_flow_version: '0.0.1' }));
  write('.formal/settings/rules/routing.md', 'old\n');
  assert.match(cli('init').out, /kept 1 file\(s\) that differ[\s\S]*rules\/routing\.md[\s\S]*--force/);
  assert.equal(config().rd_flow_version, '0.0.1');
  assert.doesNotMatch(cli('init', '--force').out, /differ/);
  assert.equal(config().rd_flow_version, now);
});

test('forced steps show up in the validation report', () => {
  start();
  cli('impl', 'scaffold', 'a', '--force');
  cli('validate', 'a');
  assert.match(fs.readFileSync(p.validationReport, 'utf8'), /## Gate overrides[\s\S]*forced into 'implement'/);
});
