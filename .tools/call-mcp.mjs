import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const name = process.argv[2];
const argsJson = process.env.MCP_ARGS ?? '{}';
const args = JSON.parse(argsJson);
const transport = new StdioClientTransport({
  command: 'node',
  args: ['node_modules/stellarium-mcp/build/index.js'],
  cwd: process.cwd(),
  env: { STELLARIUM_HOST: 'localhost', STELLARIUM_PORT: '8090', ...process.env }
});
const client = new Client({ name: 'workspace-data', version: '1.0.0' });
await client.connect(transport);
const result = await client.callTool({ name, arguments: args });
console.log(JSON.stringify(result, null, 2));
await client.close();
