// CLI behaviour that scripts and CI rely on: exit codes, refusal of agents
// that are not supported, and detection of mapped code that changed.

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { specPaths } from '../src/services/paths.js';

const BIN = fileURLToPath(new URL('../bin/rd-flow.js', import.meta.url));
const TLC_PASS = 'echo "Model checking completed. No error has been found."';
const dafnySays = (n) => `echo "Dafny program verifier finished with ${n} verified, 0 errors"`;

let root;
let p;

function cli(...args) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: root, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}
function fakeTool(tool, body) {
  const bin = path.join(root, '.formal', 'tools', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, tool), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
}
const write = (file, text) => fs.writeFileSync(path.join(root, file), text);
const map = (...code) => fs.writeFileSync(p.implementation.mapping,
  ['| Spec | Code |', '| --- | --- |', ...code.map((c) => `| \`tla/model.tla\` | \`${c}\` |`), ''].join('\n'));
const changed = () => JSON.parse(cli('status', 'a').out).checks.validation.changed_code;

function closeSpec() {
  cli('init');
  cli('spec', 'new', 'a');
  cli('tla', 'scaffold', 'a');
  fakeTool('tlc', TLC_PASS);
  fakeTool('dafny', dafnySays(1));
  assert.equal(cli('tla', 'check', 'a').code, 0);
  cli('dafny', 'scaffold', 'a');
  assert.equal(cli('dafny', 'verify', 'a').code, 0);
  cli('impl', 'scaffold', 'a');
  write('one.js', 'one\n');
  write('two.js', 'two\n');
  map('one.js:1', './one.js', 'two.js');
  const r = cli('validate', 'a');
  assert.equal(r.code, 0, r.out);
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-cli-'));
  p = specPaths(root, 'a');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test('checks exit 1 on every verdict but success', () => {
  cli('init');
  cli('spec', 'new', 'a');
  cli('tla', 'scaffold', 'a');
  cli('dafny', 'scaffold', 'a', '--force');
  const cases = [
    ['tlc', 'exit 127', 'skipped', ['tla', 'check', 'a']],
    ['tlc', 'exit 12', 'failed', ['tla', 'check', 'a']],
    ['tlc', 'exit 150', 'error', ['tla', 'check', 'a']],
    ['dafny', 'exit 127', 'skipped', ['dafny', 'verify', 'a']],
    ['dafny', 'exit 4', 'failed', ['dafny', 'verify', 'a']],
    ['dafny', dafnySays(0), 'failed', ['dafny', 'verify', 'a']],
    ['dafny', 'exit 127', 'skipped', ['dafny', 'build', 'a', '--target', 'js', '--force']],
    ['dafny', 'exit 3', 'failed', ['dafny', 'build', 'a', '--target', 'js', '--force']],
  ];
  for (const [tool, body, status, args] of cases) {
    fakeTool(tool, body);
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
    assert.match(r.out, /one\.js changed since the spec was closed \(mapping\.md:3, 4\)/);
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
  assert.deepEqual(changed(), ['one.js']);
});

test('--no-advance passes without recording code; deleted code is reported', () => {
  closeSpec();
  write('three.js', 'three\n');
  map('two.js', 'three.js');
  assert.equal(cli('validate', 'a', '--no-advance').code, 0);
  write('three.js', 'still being written\n');
  assert.equal(cli('validate', 'a', '--no-advance').code, 0);
  fs.rmSync(path.join(root, 'two.js'));
  assert.match(cli('validate', 'a').out, /'two\.js' does not exist/);
});
