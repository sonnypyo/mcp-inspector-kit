#!/usr/bin/env node
import { open } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { listTools, runSuite, replay, formatReport, SuiteError, RunError } from './index.js';
import { suite, responses } from './docs/example.js';

const usage = `MCP Inspector Kit
  mcp-inspector-kit demo [--format text|markdown|json]
  mcp-inspector-kit replay suite.json responses.json [--format text|markdown|json]
  mcp-inspector-kit list [--timeout-ms 5000] [--auto] -- command [args...]
  mcp-inspector-kit check suite.json [--format text|markdown|json] [--timeout-ms 5000] [--auto] -- command [args...]

list and check run a real process. Review the server, tool calls and arguments first.
Only check runs tools. --auto can start a second process for protocol discovery.
Reports include case IDs. list prints public tool names as JSON.`;

async function read(file, limit, kind) {
  let handle;
  try {
    handle = await open(file, 'r');
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > limit) throw new Error();
    const bytes = await handle.readFile();
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new RunError('Expected a readable ' + kind + ' JSON file up to ' + limit / 1024 + ' KiB.');
  } finally {
    await handle?.close();
  }
}

async function main(argv) {
  if (!argv.length || argv[0] === '--help' || argv[0] === '-h') {
    console.log(usage);
    return 0;
  }
  const separator = argv.indexOf('--');
  const [command, ...args] = separator < 0 ? [] : argv.slice(separator + 1);
  let options;
  try {
    options = parseArgs({
      args: separator < 0 ? argv : argv.slice(0, separator),
      allowPositionals: true,
      options: {
        format: { type: 'string' },
        'timeout-ms': { type: 'string' },
        auto: { type: 'boolean' },
      },
    });
  } catch {
    throw new RunError(usage);
  }
  const {
    values,
    positionals: [action, ...files],
  } = options;
  const live = ['check', 'list'].includes(action);
  const format = values.format ?? 'text';
  const counts = new Map([
    ['demo', 0],
    ['replay', 2],
    ['list', 0],
    ['check', 1],
  ]);
  if (
    files.length !== counts.get(action) ||
    !['text', 'markdown', 'json'].includes(format) ||
    (live ? !command : separator >= 0 || values.auto || values['timeout-ms'] !== undefined) ||
    (action === 'list' && values.format && format !== 'json') ||
    !/^\d+$/.test(values['timeout-ms'] ?? '5000')
  )
    throw new RunError(usage);
  const server = { command, args, timeoutMs: Number(values['timeout-ms'] ?? 5000), auto: values.auto };
  if (action === 'list') {
    console.log(JSON.stringify(await listTools(server), null, 2));
    return 0;
  }
  let report;
  if (action === 'demo') report = replay(suite, responses);
  else {
    const plan = await read(files[0], 256 * 1024, 'suite');
    report = live
      ? await runSuite(plan, server)
      : replay(plan, await read(files[1], 4 * 1024 * 1024, 'responses'));
  }
  console.log(formatReport(report, format));
  return report.counts.error ? 2 : report.ok ? 0 : 1;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(
    error instanceof SuiteError || error instanceof RunError
      ? error.message
      : 'Could not finish the check.',
  );
  process.exitCode = 2;
}
