/** @jest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createMCPController, type MCPExecuteContext } from '../main/mcp';

test('only a main-issued managed credential binds tools to a chat and revocation ends access', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-managed-test-'));
  const socket = net.createServer();
  await new Promise<void>((resolve) => socket.listen(0, '127.0.0.1', resolve));
  const port = (socket.address() as net.AddressInfo).port;
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  const filename = path.join(root, 'mcp.json');
  fs.writeFileSync(
    filename,
    JSON.stringify({ port, privateDataDisclosed: false }),
  );
  const contexts: MCPExecuteContext[] = [];
  const controller = createMCPController({
    filename,
    stop: () => {},
    changed: () => {},
    execute: async (_name, _args, _signal, context) => {
      contexts.push(context!);
      return [];
    },
  });
  const clients: Client[] = [];
  try {
    await controller.ready;
    const connect = async (
      connection: { url: string; headers?: Record<string, string> },
      extra = {},
    ) => {
      const client = new Client({ name: 'OpenCode test', version: '1' });
      clients.push(client);
      await client.connect(
        new StreamableHTTPClientTransport(new URL(connection.url), {
          requestInit: { headers: { ...connection.headers, ...extra } },
        }),
      );
      await client.callTool({ name: 'list_tabs', arguments: {} });
      return client;
    };
    const managed = controller.managedConnection('chat:one');
    const one = await connect(managed.connection);
    expect(contexts[0].managedControllerId).toBe('chat:one');
    await connect(controller.connection().mcpServers.kudiumbrowser, {
      'x-kudium-controller': 'chat:forged',
    });
    expect(contexts[1].managedControllerId).toBeUndefined();
    const local = controller.managedConnection('chat:local', {
      localPrompt: 'Find tabs and take a screenshot',
    });
    const client = await connect(local.connection);
    const normal = (await one.listTools()).tools;
    const compact = (await client.listTools()).tools;
    const names = compact.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'get_current_tab',
        'read_page',
        'list_tabs',
        'find_tabs',
        'discover_tools',
        'use_tool',
      ]),
    );
    expect(names).not.toContain('list_todos');
    expect(JSON.stringify(compact).length).toBeLessThan(
      JSON.stringify(normal).length / 4,
    );
    expect(normal.some((tool) => tool.name === 'use_tool')).toBe(false);
    const count = contexts.length;
    const found = await client.callTool({
      name: 'discover_tools',
      arguments: { query: 'list_todos' },
    });
    expect(found.isError).toBeFalsy();
    const content = found.content as { text: string }[];
    expect(JSON.parse(content[0].text).tools).toContainEqual(
      normal.find((tool) => tool.name === 'list_todos'),
    );
    const call = (name: string, args: Record<string, unknown>) =>
      client.callTool({
        name: 'use_tool',
        arguments: { name, arguments: args },
      });
    expect((await call('unknown', {})).isError).toBe(true);
    expect((await call('list_todos', { unexpected: true })).isError).toBe(true);
    expect(contexts).toHaveLength(count);
    expect((await call('list_todos', {})).isError).toBeFalsy();
    expect(contexts[count].managedControllerId).toBe('chat:local');
    local.dispose();
    await expect(call('list_todos', {})).rejects.toThrow();
    managed.dispose();
    await expect(
      one.callTool({ name: 'list_tabs', arguments: {} }),
    ).rejects.toThrow();
    const response = await fetch(managed.connection.url, {
      method: 'POST',
      headers: {
        ...managed.connection.headers,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    expect(response.status).toBe(401);
    expect(() => controller.managedConnection('mcp:external')).toThrow();
  } finally {
    await Promise.all(clients.map((c) => c.close()));
    await controller.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
