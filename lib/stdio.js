import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, SdkErrorCode } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { validateSuite, evaluateCase, summarize } from '../docs/contract.js';

export class RunError extends Error {}

export async function discover(client, options) {
  const names = new Set();
  const visited = new Set();
  let cursor;
  for (let page = 0; page < 32; page++) {
    const result = await client.listTools(cursor === undefined ? {} : { cursor }, options);
    for (const tool of result.tools) {
      if (names.has(tool.name)) throw new RunError('Duplicate tool name during discovery.');
      if (names.size >= 4096) throw new RunError('Tool count exceeded the discovery limit.');
      names.add(tool.name);
    }
    cursor = result.nextCursor;
    if (cursor === undefined) return names;
    if (visited.has(cursor)) throw new RunError('Discovery returned a repeated page cursor.');
    visited.add(cursor);
  }
  throw new RunError('Tool discovery exceeded 32 pages.');
}

function timedOut(error) {
  return error?.code === SdkErrorCode.RequestTimeout;
}

async function withServer({ command, args = [], timeoutMs = 5000, auto = false }, run) {
  if (
    typeof command !== 'string' ||
    !command.trim() ||
    !Array.isArray(args) ||
    args.some((arg) => typeof arg !== 'string')
  ) {
    throw new RunError('Specify a trusted server executable and its arguments.');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60000 || typeof auto !== 'boolean')
    throw new RunError('Use a timeout of 100–60000 milliseconds and a boolean auto option.');
  const client = new Client(
    { name: 'mcp-inspector-kit', version: '0.1.0' },
    {
      versionNegotiation: {
        mode: auto ? 'auto' : 'legacy',
        probe: { timeoutMs: Math.min(timeoutMs, 1500) },
      },
    },
  );
  const options = { timeout: timeoutMs, maxTotalTimeout: timeoutMs };
  const home = await mkdtemp(join(tmpdir(), 'mcp-kit-'));
  const transport = new StdioClientTransport({
    command,
    args,
    stderr: 'ignore',
    maxBufferSize: 4 * 1024 * 1024,
    env: { HOME: home, USERPROFILE: home },
  });
  let stage = 'Server initialization';
  try {
    await client.connect(transport, options);
    stage = 'Tool discovery';
    const names = await discover(client, options);
    stage = 'Tool execution';
    return await run(client, names, options);
  } catch (error) {
    if (error instanceof RunError) throw error;
    throw new RunError(
      stage + (timedOut(error) ? ' timed out.' : ' failed. Check the server command and protocol.'),
    );
  } finally {
    try {
      await client.close();
    } finally {
      await transport.close();
      await rm(home, { recursive: true, force: true });
    }
  }
}

export function listTools(options) {
  return withServer(options, (_client, names) => Array.from(names).sort());
}

export async function runSuite(suite, options) {
  const plan = structuredClone(validateSuite(suite));
  return withServer(options, async (client, names, requestOptions) => {
    const cases = [];
    let stopped = false;
    for (const test of plan.cases) {
      const failure = (reason) => ({ id: test.id, status: 'error', reason, checks: [] });
      if (stopped) cases.push(failure('session-stopped'));
      else if (!names.has(test.tool)) cases.push(failure('tool-not-listed'));
      else {
        try {
          const response = await client.callTool(
            { name: test.tool, arguments: test.arguments },
            requestOptions,
          );
          cases.push(evaluateCase(test, response));
        } catch (error) {
          // Never accept a protocol failure as a tool-level isError result.
          cases.push(failure(timedOut(error) ? 'timeout' : 'call-failed'));
          stopped = true;
        }
      }
    }
    return summarize(cases);
  });
}
