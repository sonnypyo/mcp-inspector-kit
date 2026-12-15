// This module runs unchanged in the playground and the stdio runner.
const label = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const toolName = /^[A-Za-z0-9_.-]{1,128}$/;
const kinds = ['string', 'number', 'integer', 'boolean', 'object', 'array', 'null'];
const operators = ['equals', 'type', 'length', 'contains', 'absent'];
const missing = Symbol('missing');
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const only = (value, names) => record(value) && Object.keys(value).every((key) => names.includes(key));

export class SuiteError extends Error {}

function requireValid(valid, message) {
  if (!valid) throw new SuiteError(message);
}

function isJson(value, depth = 0) {
  if (depth > 48) return false;
  if (value === null || ['string', 'boolean'].includes(typeof value) || Number.isFinite(value))
    return true;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (!Object.hasOwn(value, i) || !isJson(value[i], depth + 1)) return false;
    }
    return true;
  }
  return (
    record(value) &&
    [null, Object.prototype].includes(Object.getPrototypeOf(value)) &&
    Object.values(value).every((x) => isJson(x, depth + 1))
  );
}

function validateCheck(check, location) {
  requireValid(
    only(check, ['path', ...operators]) &&
      typeof check.path === 'string' &&
      check.path.length <= 512 &&
      (check.path === '' || check.path.startsWith('/')) &&
      !/~(?![01])/.test(check.path),
    location + ' needs a valid JSON Pointer and a supported check.',
  );
  const ops = operators.filter((key) => Object.hasOwn(check, key));
  requireValid(ops.length === 1, location + ' needs exactly one operator.');
  const op = ops[0];
  if (op === 'type') requireValid(kinds.includes(check.type), location + ' has an unknown type.');
  if (op === 'length')
    requireValid(
      Number.isSafeInteger(check.length) && check.length >= 0,
      location + ' needs a non-negative integer length.',
    );
  if (op === 'contains')
    requireValid(
      typeof check.contains === 'string' && check.contains.length > 0,
      location + ' needs a nonempty substring.',
    );
  if (op === 'absent') requireValid(check.absent === true, location + ' needs absent set to true.');
}

function validateCase(test, i) {
  const at = 'Case ' + (i + 1);
  requireValid(
    only(test, ['id', 'tool', 'arguments', 'expect']),
    at + ' must contain only id, tool, arguments and expect.',
  );
  requireValid(
    typeof test.id === 'string' && label.test(test.id),
    at + ' needs a public identifier (1–64 ASCII letters, digits, dots, hyphens or underscores).',
  );
  requireValid(
    typeof test.tool === 'string' && toolName.test(test.tool),
    at + ' needs a valid tool name.',
  );
  requireValid(record(test.arguments), at + ' needs an arguments object.');
  requireValid(
    only(test.expect, ['isError', 'checks']) && typeof test.expect.isError === 'boolean',
    at + ' must explicitly expect isError true or false.',
  );
  const checks = test.expect.checks;
  requireValid(
    Array.isArray(checks) && checks.length <= 32,
    at + ' needs an array of up to 32 checks.',
  );
  checks.forEach((check, index) => validateCheck(check, at + ', check ' + (index + 1)));
}

export function validateSuite(suite) {
  requireValid(
    only(suite, ['version', 'cases']) &&
      suite.version === 1 &&
      Array.isArray(suite.cases) &&
      suite.cases.length > 0 &&
      suite.cases.length <= 64,
    'Supply a version 1 suite with 1–64 cases.',
  );
  requireValid(isJson(suite), 'Suites must use finite JSON values with at most 48 nesting levels.');
  const ids = new Set();
  suite.cases.forEach((test, i) => {
    validateCase(test, i);
    requireValid(!ids.has(test.id), 'Duplicate case ID at position ' + (i + 1) + '.');
    ids.add(test.id);
  });
  return suite;
}

function lookup(root, pointer) {
  let node = root;
  for (const part of pointer.split('/').slice(1)) {
    const key = part.replaceAll('~1', '/').replaceAll('~0', '~');
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, key)) return missing;
    if (Array.isArray(node) && !/^(0|[1-9]\d*)$/.test(key)) return missing;
    node = node[key];
  }
  return node;
}

function equal(left, right) {
  if (left === right) return true;
  if (
    !left ||
    !right ||
    typeof left !== 'object' ||
    typeof right !== 'object' ||
    Array.isArray(left) !== Array.isArray(right)
  )
    return false;
  const keys = Object.keys(right);
  return (
    keys.length === Object.keys(left).length &&
    keys.every((k) => Object.hasOwn(left, k) && equal(left[k], right[k]))
  );
}

function matches(result, check, op) {
  const actual = lookup(result, check.path);
  if (op === 'absent') return actual === missing;
  if (actual === missing) return false;
  if (op === 'equals') return equal(actual, check.equals);
  if (op === 'contains') return typeof actual === 'string' && actual.includes(check.contains);
  if (op === 'length')
    return Array.isArray(actual)
      ? actual.length === check.length
      : typeof actual === 'string' && Array.from(actual).length === check.length;
  if (check.type === 'integer') return Number.isInteger(actual);
  const type = actual === null ? 'null' : Array.isArray(actual) ? 'array' : typeof actual;
  return type === check.type;
}

function base64(value) {
  if (typeof value !== 'string') return false;
  try {
    atob(value);
    return true;
  } catch {
    return false;
  }
}

// Check the required fields of the MCP content union without loading an SDK in the browser.
function validBlock(block) {
  if (!record(block)) return false;
  switch (block.type) {
    case 'text':
      return typeof block.text === 'string';
    case 'image':
    case 'audio':
      return typeof block.mimeType === 'string' && base64(block.data);
    case 'resource_link':
      return typeof block.uri === 'string' && typeof block.name === 'string';
    case 'resource': {
      const { resource } = block;
      return (
        record(resource) &&
        typeof resource.uri === 'string' &&
        (typeof resource.text === 'string' || base64(resource.blob))
      );
    }
    default:
      return false;
  }
}

// Keep values, paths, arguments and transport messages out of the report.
function evaluate(test, result) {
  const valid =
    record(result) &&
    Array.isArray(result.content) &&
    result.content.every(validBlock) &&
    (!Object.hasOwn(result, 'structuredContent') || record(result.structuredContent)) &&
    (!Object.hasOwn(result, 'isError') || typeof result.isError === 'boolean');
  if (!valid) return { id: test.id, status: 'error', reason: 'invalid-response', checks: [] };
  const checks = [{ operator: 'isError', pass: (result.isError ?? false) === test.expect.isError }];
  for (const check of test.expect.checks) {
    const operator = operators.find((key) => Object.hasOwn(check, key));
    checks.push({ operator, pass: matches(result, check, operator) });
  }
  return { id: test.id, status: checks.every((c) => c.pass) ? 'pass' : 'fail', checks };
}

export function evaluateCase(test, result) {
  validateSuite({ version: 1, cases: [test] });
  return evaluate(test, result);
}

export function summarize(cases) {
  const counts = { pass: 0, fail: 0, error: 0 };
  for (const item of cases) counts[item.status]++;
  return { version: 1, ok: counts.fail + counts.error === 0 && cases.length > 0, counts, cases };
}

export function replay(suite, responses) {
  validateSuite(suite);
  requireValid(record(responses), 'Use one JSON object with case IDs as keys.');
  requireValid(
    Object.keys(responses).every((id) => suite.cases.some((test) => test.id === id)),
    'Response keys must match case IDs.',
  );
  return summarize(
    suite.cases.map((test) =>
      Object.hasOwn(responses, test.id)
        ? evaluate(test, responses[test.id])
        : { id: test.id, status: 'error', reason: 'missing-response', checks: [] },
    ),
  );
}
