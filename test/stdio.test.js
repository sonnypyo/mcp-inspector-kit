import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runSuite, listTools, RunError, SuiteError } from '../index.js';
import { discover } from '../lib/stdio.js';

const server = fileURLToPath(new URL('../fixtures/server.mjs', import.meta.url));
const cli = fileURLToPath(new URL('../cli.js', import.meta.url));
const options = (mode) => ({ command: process.execPath, args: [server, mode] });
const reject = { id: 'reject', tool: 'reject', arguments: {}, expect: { isError: true, checks: [] } };
const echo = {
  id: 'echo',
  tool: 'echo',
  arguments: { message: 'sensitive payload' },
  expect: {
    isError: false,
    checks: [
      { path: '/content/0/text', equals: 'sensitive payload' },
      { path: '/structuredContent/inherited', equals: false },
    ],
  },
};
const plan = { version: 1, cases: [reject, echo] };

test('finds tools on page two and calls both in order', async () => {
  assert.deepEqual(await listTools(options('ok')), ['echo', 'reject']);
  const report = await runSuite(plan, options('ok'));
  assert.equal(report.ok, true);
  assert.deepEqual(
    report.cases.map((c) => c.id),
    ['reject', 'echo'],
  );
  assert.ok((await runSuite(plan, { ...options('ok'), auto: true })).ok);
});
test('refuses duplicate declarations and repeated or endless cursors', async () => {
  await assert.rejects(
    discover({ listTools: () => ({ tools: [{ name: 'x' }, { name: 'x' }] }) }),
    /Duplicate/,
  );
  await assert.rejects(discover({ listTools: () => ({ tools: [], nextCursor: 'loop' }) }), /repeated/);
  let count = 0;
  await assert.rejects(
    discover({ listTools: () => ({ tools: [], nextCursor: String(count++) }) }),
    /32 pages/,
  );
  assert.equal(count, 32);
});
test('tool absence is an execution error, not a negative assertion', async () => {
  const report = await runSuite(
    { ...plan, cases: [{ ...reject, tool: 'missing' }, echo] },
    options('ok'),
  );
  assert.equal(report.cases[0].reason, 'tool-not-listed');
  assert.equal(report.cases[1].status, 'pass');
});
test('RPC errors and disconnects halt the session and never count as expected rejection', async () => {
  for (const mode of ['error', 'disconnect']) {
    const report = await runSuite(plan, options(mode));
    assert.deepEqual(
      report.cases.map((x) => x.reason),
      ['call-failed', 'session-stopped'],
    );
    assert.doesNotMatch(JSON.stringify(report), /sensitive/);
  }
});
test('a stalled call times out and the process closes', { timeout: 8000 }, async () => {
  const report = await runSuite(plan, { ...options('stall'), timeoutMs: 1000 });
  assert.equal(report.cases[0].reason, 'timeout');
});
test('rejects invalid plans and settings without spawning', async () => {
  await assert.rejects(runSuite({}, {}), SuiteError);
  await assert.rejects(listTools({ command: '', args: [] }), RunError);
  await assert.rejects(listTools({ ...options('ok'), timeoutMs: 0 }), RunError);
  await assert.rejects(listTools({ command: 'intentionally-missing-mcp-binary' }), RunError);
});

const invoke = (args) =>
  new Promise((resolve) =>
    execFile(
      process.execPath,
      [cli, ...args],
      { timeout: 12000, env: { ...process.env, KIT_SECRET: 'sensitive env' } },
      (err, stdout, stderr) => resolve({ code: err?.code ?? 0, stdout, stderr }),
    ),
  );

test('replay reads UTF-8 BOM files and rejects invalid bytes instead of replacing them', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'kit-encoding-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const suite = join(dir, 'suite.json');
  const result = join(dir, 'result.json');
  await writeFile(suite, '\uFEFF' + JSON.stringify({ version: 1, cases: [reject] }));
  const reply = JSON.stringify({
    reject: { content: [{ type: 'text', text: 'private' }], isError: true },
  });
  await writeFile(result, '\uFEFF' + reply);
  assert.equal((await invoke(['replay', suite, result])).code, 0);
  const bytes = Buffer.from(reply);
  bytes[bytes.indexOf('private')] = 0xff;
  await writeFile(result, bytes);
  const failed = await invoke(['replay', suite, result]);
  assert.equal(failed.code, 2);
  assert.equal(failed.stdout, '');
  assert.doesNotMatch(failed.stderr, /private|kit-encoding/);
});

test('CLI separates flags, child arguments and the three exit codes without emitting payloads', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'kit-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'suite.json');
  await writeFile(file, JSON.stringify(plan));
  const run = (mode) =>
    invoke([
      'check',
      file,
      '--format',
      'json',
      '--',
      process.execPath,
      server,
      mode,
      '--format',
      'unused',
    ]);
  const success = await run('ok');
  assert.equal(success.code, 0);
  assert.equal(success.stderr, '');
  assert.equal(JSON.parse(success.stdout).ok, true);
  const error = await run('error');
  assert.equal(error.code, 2);
  await writeFile(
    file,
    JSON.stringify({ version: 1, cases: [{ ...reject, expect: { isError: false, checks: [] } }] }),
  );
  const mismatch = await run('ok');
  assert.equal(mismatch.code, 1);
  assert.doesNotMatch(JSON.stringify({ success, error, mismatch }), /sensitive/);
  assert.equal((await invoke(['check', file])).code, 2);
  assert.equal((await invoke(['demo', '--', 'false'])).code, 2);
  assert.equal((await invoke(['demo', '--format', 'markdown'])).code, 0);
  assert.equal((await invoke(['replay', file, 'not-a-file'])).code, 2);
  await writeFile(join(dir, 'response.json'), JSON.stringify({ reject: { content: [] } }));
  assert.equal((await invoke(['replay', file, join(dir, 'response.json')])).code, 0);
});
