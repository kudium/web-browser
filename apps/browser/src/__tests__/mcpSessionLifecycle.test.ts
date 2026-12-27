/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import net from 'net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  createMCPController,
  MCP_SESSION_IDLE_MS,
  MCPExecuteContext,
} from '../main/mcp';

it('expires idle connections once, preserves active requests, and groups only the same credential', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-mcp-lifetime-'));
  const socket = net.createServer();
  await new Promise<void>((resolve) => socket.listen(0, '127.0.0.1', resolve));
  const { port } = socket.address() as net.AddressInfo;
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  const filename = path.join(root, 'mcp.json');
  fs.writeFileSync(
    filename,
    JSON.stringify({ port, privateDataDisclosed: false }),
  );
  const contexts: MCPExecuteContext[] = [];
  const closed = jest.fn();
  let release!: () => void,
    entered!: () => void,
    hold = false;
  const controller = createMCPController({
    filename,
    stop: () => {},
    changed: () => {},
    sessionClosed: closed,
    execute: async (_name, _args, _signal, context) => {
      contexts.push(context!);
      if (hold && _name === 'list_devices') {
        entered();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return null;
    },
  });
  const clients: Client[] = [];
  let expire!: () => void;
  const realTimeout = global.setTimeout;
  const timer = jest.spyOn(global, 'setTimeout').mockImplementation(((
    callback: () => void,
    delay?: number,
    ...args: unknown[]
  ) => {
    if (delay === MCP_SESSION_IDLE_MS) expire = callback;
    return realTimeout(callback, delay, ...args);
  }) as typeof setTimeout);
  try {
    await controller.ready;
    const connection = controller.connection().mcpServers.kudiumbrowser;
    const connect = async (headers: Record<string, string>) => {
      const client = new Client({ name: 'Muse', version: '1' });
      clients.push(client);
      await client.connect(
        new StreamableHTTPClientTransport(new URL(connection.url), {
          requestInit: { headers },
        }),
      );
      await client.callTool({ name: 'list_tabs', arguments: {} });
      return client;
    };
    const one = await connect(connection.headers!);
    await connect(connection.headers!);
    const separate = controller.agentConnection('hermes', true)!.mcpServers
      .kudiumbrowser;
    await connect(separate.headers!);
    expect(contexts[0].clientIdentity).toBe(contexts[1].clientIdentity);
    expect(contexts[0].sessionId).not.toBe(contexts[1].sessionId);
    expect(contexts[0].clientIdentity).not.toBe(contexts[2].clientIdentity);
    hold = true;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const request = one.callTool({ name: 'list_devices', arguments: {} });
    await started;
    // The same HTTP session must route a second request before the first settles.
    const tabs = await one.callTool({ name: 'list_tabs', arguments: {} });
    expect(tabs.isError).not.toBe(true);
    expect(contexts[4].sessionId).toBe(contexts[3].sessionId);
    expire();
    expect(closed).not.toHaveBeenCalled();
    release();
    await request;
    await new Promise<void>((resolve) => setImmediate(resolve));
    const idleExpiry = expire;
    idleExpiry();
    const id = (one.transport as StreamableHTTPClientTransport).sessionId!;
    expect(closed).toHaveBeenCalledTimes(1);
    expect(closed).toHaveBeenCalledWith(id);
    idleExpiry();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(controller.closeSession(id)).toBe(false);
    await expect(
      one.callTool({ name: 'list_tabs', arguments: {} }),
    ).rejects.toThrow();
  } finally {
    release?.();
    timer.mockRestore();
    await Promise.all(clients.map((client) => client.close()));
    await controller.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
