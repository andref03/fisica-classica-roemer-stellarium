import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const transport = new StdioClientTransport({
  command: 'node',
  args: ['node_modules/stellarium-mcp/build/index.js'],
  cwd: process.cwd(),
  env: { STELLARIUM_HOST: 'localhost', STELLARIUM_PORT: '8090', ...process.env }
});
const client = new Client({ name: 'workspace-inspector', version: '1.0.0' });
await client.connect(transport);
const result = await client.listTools();
console.log(JSON.stringify(result.tools.map(t => ({name:t.name, description:t.description, inputSchema:t.inputSchema})), null, 2));
await client.close();
