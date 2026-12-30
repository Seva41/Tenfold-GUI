// Las herramientas como servidor MCP. El SDK revisa los argumentos con código que arma al vuelo, así que esto corre en Node (el
// proceso principal o la terminal), nunca en la interfaz.
import { fromJsonSchema, McpServer } from '@modelcontextprotocol/server';
import { INSTRUCTIONS, TOOLS } from './defs';
import type { Run } from './host';

type Schema = Parameters<typeof fromJsonSchema>[0];
/** Se arman una sola vez: por HTTP hay un servidor nuevo en cada pedido. */
const schemas = new Map(TOOLS.map(t => [t.name, fromJsonSchema<Record<string, unknown>>(t.input as Schema)]));

export function agentServer(run: Run, version: string, client: string): McpServer {
  const server = new McpServer({ name: 'tenfold-studio', version }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS });
  for (const t of TOOLS) server.registerTool(t.name, { description: t.description, inputSchema: schemas.get(t.name)!, annotations: { readOnlyHint: !!t.reads, openWorldHint: false } }, async args => {
    const r = await run(t.name, args, client);
    return { content: [{ type: 'text' as const, text: r.text }, ...(r.image ? [{ type: 'image' as const, ...r.image }] : [])], ...(r.error ? { isError: true } : {}) };
  });
  return server;
}
