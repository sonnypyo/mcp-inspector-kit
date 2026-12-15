import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSuite, SuiteError, evaluateCase, replay, formatReport } from '../index.js';
import { suite, responses } from '../docs/example.js';

const one = (checks = [], isError = false) => ({
  id: 'test',
  tool: 'echo',
  arguments: {},
  expect: { isError, checks },
});
const sample = {
  content: [{ type: 'text', text: 'A🧪' }],
  structuredContent: { '~/': { value: 2 }, list: [true, null], empty: '', key: { a: 1, b: 2 } },
};

test('demo scores expected tool errors and successes independently', () => {
  const report = replay(suite, responses);
  assert.equal(report.ok, true);
  assert.deepEqual(report.counts, { pass: 3, fail: 0, error: 0 });
  assert.equal(
    replay(suite, { ...responses, duplicate: { ...responses.duplicate, isError: false } }).counts.fail,
    1,
  );
});
test('pointer escapes, Unicode length, exact object equality and type tests', () => {
  const checks = [
    { path: '', type: 'object' },
    { path: '/structuredContent/~0~1/value', type: 'integer' },
    { path: '/structuredContent/key', equals: { b: 2, a: 1 } },
    { path: '/structuredContent/list', equals: [true, null] },
    { path: '/structuredContent/list/1', type: 'null' },
    { path: '/content/0/text', length: 2 },
    { path: '/content/0/text', contains: '🧪' },
    { path: '/structuredContent/empty', length: 0 },
  ];
  assert.equal(evaluateCase(one(checks), sample).status, 'pass');
});
test('only own JSON keys are readable, including keys that look like prototypes', () => {
  const checks = [
    '/constructor',
    '/toString',
    '/content/length',
    '/content/00',
    '/content/-',
    '/__proto__',
  ].map((path) => ({ path, absent: true }));
  assert.equal(evaluateCase(one(checks), sample).status, 'pass');
  const explicit = JSON.parse('{"content":[],"structuredContent":{"__proto__":0}}');
  assert.equal(
    evaluateCase(one([{ path: '/structuredContent/__proto__', equals: 0 }]), explicit).status,
    'pass',
  );
});
test('missing, null, and mismatched values do not compare equal', () => {
  for (const check of [
    { path: '/missing', equals: null },
    { path: '/structuredContent/list/1', absent: true },
    { path: '/structuredContent/key', equals: { b: 2 } },
    { path: '/structuredContent/list', equals: [null, true] },
    { path: '/content', type: 'object' },
    { path: '/content/0', length: 1 },
    { path: '/content', contains: 'A' },
  ])
    assert.equal(evaluateCase(one([check]), sample).status, 'fail');
});
test('a missing or malformed result cannot satisfy expected failures', () => {
  for (const invalid of [
    null,
    [],
    { isError: true },
    { content: [{ type: 'text' }] },
    { content: [], isError: 1 },
    { content: [], structuredContent: [] },
  ]) {
    assert.equal(evaluateCase(one([], true), invalid).status, 'error');
  }
  assert.equal(replay(suite, {}).counts.error, 3);
  assert.throws(() => replay(suite, { extra: sample }), SuiteError);
});
test('malformed media and resource blocks cannot pass an expected tool error', () => {
  const plan = { version: 1, cases: [one([], true)] };
  for (const block of [
    { type: 'image' },
    { type: 'audio', mimeType: 'audio/wav', data: 'not-base64!' },
    { type: 'image', data: 'YQ==' },
    { type: 'resource_link', uri: 'test://item' },
    { type: 'resource', resource: { uri: 'test://item' } },
    { type: 'resource', resource: { text: 'missing URI' } },
    { type: 'resource', resource: { uri: 'test://item', blob: '!' } },
    { type: 'other' },
  ]) {
    const report = replay(plan, {
      test: { content: [{ type: 'text', text: 'ok' }, block], isError: true },
    });
    assert.equal(report.ok, false);
    assert.equal(report.cases[0].reason, 'invalid-response');
    assert.deepEqual(report.cases[0].checks, []);
  }
});
test('replay accepts each supported content shape without including payloads in reports', () => {
  const content = [
    { type: 'text', text: 'private' },
    { type: 'image', data: 'YQ==', mimeType: 'image/png' },
    { type: 'audio', data: 'YQ==', mimeType: 'audio/wav' },
    { type: 'resource_link', uri: 'test://private', name: 'item' },
    { type: 'resource', resource: { uri: 'test://private', text: '' } },
    { type: 'resource', resource: { uri: 'test://private', blob: 'YQ==' } },
  ];
  const item = evaluateCase(one([{ path: '/content', length: 6 }]), { content });
  assert.equal(item.status, 'pass');
  assert.doesNotMatch(JSON.stringify(item), /private|YQ==/);
});
test('unknown fields and ambiguous assertions fail before execution', () => {
  const plan = (item) => ({ version: 1, cases: [item] });
  for (const testCase of [
    { ...one(), id: 'bad<name>' },
    { ...one(), command: 'never' },
    { ...one(), arguments: null },
    { ...one(), expect: { checks: [] } },
    { ...one(), tool: '' },
    one([{ path: 'bad', type: 'string' }]),
    one([{ path: '/bad~2', length: 2 }]),
    one([{ path: '', equals: null, length: 1 }]),
    one([{ path: '', type: 'bogus' }]),
    one([{ path: '', absent: false }]),
    one([{ path: '', length: -1 }]),
    one([{ path: '', contains: '' }]),
    one([{ path: '', typo: 1 }]),
    one([{ path: '', equals: Infinity }]),
  ])
    assert.throws(() => validateSuite(plan(testCase)), SuiteError);
  for (const invalid of [
    null,
    {},
    { version: 1, cases: [] },
    { version: 1, cases: new Array(1) },
    { version: 1, cases: [one(), one()] },
    { ...suite, version: 2 },
    { ...suite, env: {} },
    plan(one(Array(33).fill({ path: '', type: 'object' }))),
  ])
    assert.throws(() => validateSuite(invalid), SuiteError);
});
test('only public IDs and check numbers are printed', () => {
  const report = replay(
    { version: 1, cases: [one([{ path: '/secret-field', equals: 'secret-expected' }])] },
    { test: { content: [{ type: 'text', text: 'secret-value' }] } },
  );
  for (const format of ['text', 'json', 'markdown']) {
    const output = formatReport(report, format);
    assert.doesNotMatch(output, /secret/);
    assert.match(output, /equals/);
  }
  assert.match(formatReport(report, 'markdown'), /#1 equals/);
  assert.throws(() => formatReport(report, 'xml'));
});
