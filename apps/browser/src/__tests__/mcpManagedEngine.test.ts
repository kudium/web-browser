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
