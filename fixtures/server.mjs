import { createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';

const mode = process.argv[2];
for await (const line of createInterface({ input: stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  const reply = (value) => stdout.write(JSON.stringify({ id, jsonrpc: '2.0', ...value }) + '\n');
  if (method === 'initialize') {
    reply({
      result: {
        protocolVersion: params.protocolVersion,
        serverInfo: { name: 'fixture', version: '1.0' },
        capabilities: { tools: {} },
      },
    });
  } else if (method === 'tools/list') {
    const page = params?.cursor === 'next';
    const tool = (name) => ({ name, inputSchema: { type: 'object' } });
    reply({
      result: {
        tools: page ? [tool('echo')] : [tool('reject')],
        ...(page ? {} : { nextCursor: 'next' }),
      },
    });
  } else if (method === 'tools/call') {
    console.error('sensitive server stderr');
    if (mode === 'stall') continue;
    if (mode === 'disconnect') process.exit(0);
    if (mode === 'error') {
      reply({ error: { code: -32602, message: 'sensitive transport details' } });
      continue;
    }
    const bad = params.name === 'reject';
    reply({
      result: {
        isError: bad,
        content: [{ type: 'text', text: bad ? 'sensitive denial' : params.arguments.message }],
        structuredContent: { inherited: Boolean(process.env.KIT_SECRET) },
      },
    });
  } else reply({ error: { code: -32601, message: 'unsupported' } });
}
