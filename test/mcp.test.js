// MCP server tests: a real client talks to `rd-flow mcp` over stdio.
// Fake `tlc` / `dafny` scripts stand in for the toolchain.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { resolveProjectRoot } from '../src/mcp/server.js';

const BIN = fileURLToPath(new URL('../bin/rd-flow.js', import.meta.url));
const name = 'demo';
let root;
let client;
let transport;
let protocolErrors;

function fakeTool(tool, body) {
  const bin = path.join(root, '.formal', 'tools', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, tool), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
}
const TLC_PASS = 'echo "Model checking completed. No error has been found."';
const TLC_VIOLATION = 'echo "Error: Invariant Inv is violated."; exit 12';
const DAFNY_OK = 'echo "Dafny program verifier finished with 3 verified, 0 errors"';

const call = (tool, args = {}, options) => client.callTool({ name: tool, arguments: args }, options);
async function ok(tool, args) {
  const r = await call(tool, args);
  assert.ok(!r.isError, `${tool}: ${r.content[0].text}`);
  return r.structuredContent;
}
async function refused(tool, args, pattern) {
  const r = await call(tool, args);
  assert.equal(r.isError, true, `${tool} should be refused`);
  assert.match(r.content[0].text, pattern);
}
async function waitFor(what, cond) {
  const deadline = Date.now() + 10_000;
  while (!cond()) {
    assert.ok(Date.now() < deadline, `timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}
// A tlc that records its pid and hangs; `exec` so the pid is the sleeper's.
async function startHangingCheck(options) {
  const pidFile = path.join(root, 'tlc.pid');
  fakeTool('tlc', `echo $$ > "${pidFile}.tmp"; mv "${pidFile}.tmp" "${pidFile}"; exec sleep 60`);
  const pending = call('tla_check', { name }, options).then(() => 'resolved', () => 'rejected');
  await waitFor('tlc to start', () => fs.existsSync(pidFile));
  return { pending, pid: Number(fs.readFileSync(pidFile, 'utf8')) };
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flow-mcp-'));
  transport = new StdioClientTransport({ command: process.execPath, args: [BIN, 'mcp', '--project', root], stderr: 'ignore' });
  client = new Client({ name: 'test', version: '0' });
  protocolErrors = [];
  client.onerror = (e) => protocolErrors.push(e.message);
  await client.connect(transport);
});
afterEach(async () => {
  await client.close();
  fs.rmSync(root, { recursive: true, force: true });
});

test('tools have names every client accepts, descriptions and closed schemas', async () => {
  const { tools } = await client.listTools();
  assert.equal(tools.length, 16);
  for (const t of tools) {
    assert.match(t.name, /^[a-z_]{1,64}$/);
    assert.ok(t.description);
    assert.equal(t.inputSchema.additionalProperties, false);
  }
});

test('a spec can be driven from init to validated', async () => {
  await ok('workflow_init');
  await ok('spec_create', { name, title: 'Demo' });
  assert.deepEqual(await ok('spec_list'), { specs: [name] });
  await ok('tla_scaffold', { name });
  await refused('dafny_scaffold', { name }, /gate for 'dafny-refine' not satisfied/);

  fakeTool('tlc', TLC_PASS);
  fakeTool('dafny', DAFNY_OK);
  assert.equal((await ok('tla_check', { name })).ok, true);
  await ok('dafny_scaffold', { name });
  assert.equal((await ok('dafny_verify', { name })).status, 'verified');
  assert.equal((await ok('workflow_gate', { name })).ok, true);
  await ok('implementation_scaffold', { name });

  const blocked = await ok('validate_run', { name });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.blockers.length > 0);

  const mapping = path.join(root, '.formal/specs', name, 'implementation/mapping.md');
  fs.writeFileSync(path.join(root, 'impl.js'), '// code\n');
  fs.writeFileSync(mapping, '| Spec | Code |\n| --- | --- |\n| `tla/model.tla` | `impl.js:1` |\n');
  assert.equal((await ok('validate_run', { name })).ok, true);
  assert.equal((await ok('workflow_status', { name })).manifest.current_phase, 'validate');

  fs.writeFileSync(path.join(root, 'impl.js'), '// changed\n');
  assert.deepEqual((await ok('workflow_status', { name })).checks.validation.changed_code, ['impl.js']);
  assert.equal((await ok('validate_run', { name })).ok, false);
  assert.equal((await ok('validate_run', { name, accept_code: true })).ok, true);
  // Installer/service log lines must never reach the protocol stream.
  assert.deepEqual(protocolErrors, []);
});

test('failed and skipped checks are ok: false and keep the gate closed', async () => {
  await ok('workflow_init');
  await ok('spec_create', { name });
  await ok('tla_scaffold', { name });
  fakeTool('tlc', TLC_VIOLATION);
  const failed = await ok('tla_check', { name });
  assert.deepEqual([failed.ok, failed.status], [false, 'failed']);
  fakeTool('tlc', 'exit 127');
  const skipped = await ok('tla_check', { name });
  assert.deepEqual([skipped.ok, skipped.status], [false, 'skipped']);
  assert.equal((await ok('workflow_gate', { name, phase: 'dafny-refine' })).ok, false);
});

test('names that would escape the specs directory are rejected', async () => {
  await ok('workflow_init');
  for (const bad of ['../../evil', '/etc', 'a/b', '..']) {
    const outcome = await call('tla_scaffold', { name: bad }).then((r) => r.isError === true, () => true);
    assert.equal(outcome, true, bad);
  }
});

test('the server answers other calls while a check runs, and cancelling kills the tool', async () => {
  await ok('workflow_init');
  await ok('spec_create', { name });
  await ok('tla_scaffold', { name });
  const abort = new AbortController();
  const { pending, pid } = await startHangingCheck({ signal: abort.signal });

  assert.deepEqual(await ok('spec_list'), { specs: [name] });
  abort.abort();
  assert.equal(await pending, 'rejected');
  await waitFor('tlc to be killed', () => !alive(pid));
  // The cancelled run leaves no verdict behind.
  assert.equal((await ok('workflow_status', { name })).manifest.checks.tla.status, 'pending');
});

test('terminating the server does not orphan a running check', async () => {
  await ok('workflow_init');
  await ok('spec_create', { name });
  await ok('tla_scaffold', { name });
  const { pending, pid } = await startHangingCheck();
  process.kill(transport.pid, 'SIGTERM');
  assert.equal(await pending, 'rejected');
  await waitFor('tlc to be killed', () => !alive(pid));
});

test('project root: --project, then CLAUDE_PROJECT_DIR, then the working directory', () => {
  const other = os.tmpdir();
  assert.equal(resolveProjectRoot(root, { CLAUDE_PROJECT_DIR: other }, '/'), root);
  assert.equal(resolveProjectRoot(undefined, { CLAUDE_PROJECT_DIR: root }, other), root);
  assert.equal(resolveProjectRoot(undefined, {}, root), root);
  assert.throws(() => resolveProjectRoot(path.join(root, 'missing'), {}, '/'), /not found/);
});
