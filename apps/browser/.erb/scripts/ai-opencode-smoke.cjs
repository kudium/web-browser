// Uses the installed OpenCode binary with a synthetic local model and disposable MCP profile.
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  http = require('node:http'),
  assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-opencode-check-'));
const project = path.resolve(__dirname, '../..');
(async () => {
  let engine, mcp, server, connection;
  const requests = [],
    contexts = [];
  try {
    await require('esbuild').build({
      stdin: {
        contents: `export {AIOpenCode} from '${project}/src/main/aiOpenCode';export {createMCPController} from '${project}/src/main/mcp';`,
        resolveDir: project,
      },
      bundle: true,
      platform: 'node',
      format: 'cjs',
      packages: 'external',
      outfile: path.join(root, 'adapter.cjs'),
    });
    const { AIOpenCode, createMCPController } = require(
      path.join(root, 'adapter.cjs'),
    );
    server = http.createServer(async (req, res) => {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw || '{}');
      requests.push(body);
      const tools = body.tools || [];
      const name = tools.find((t) => t.function?.name.endsWith('_list_tabs'))
        ?.function.name;
      const hasTool = body.messages?.some((m) => m.role === 'tool');
      if (!hasTool && !name) {
        const sessionId = engine.sessions.get('fixture');
        const session = await engine.json(
          '/session/' +
            sessionId +
            '?directory=' +
            encodeURIComponent(fs.realpathSync(root)),
        );
        assert.equal(
          fs.realpathSync(session.directory),
          fs.realpathSync(root),
          'OpenCode session uses the linked directory',
        );
        console.log(
          'Tool names:',
          tools.map((t) => t.function?.name),
        );
        res.writeHead(400);
        res.end('Missing browser tools');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const send = (delta, finish_reason = null) =>
        res.write(
          `data: ${JSON.stringify({ id: 'chatcmpl-fixture', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta, finish_reason }] })}\n\n`,
        );
      if (hasTool) {
        send({ role: 'assistant', content: 'Browser tabs verified.' });
        send({}, 'stop');
      } else {
        send({
          role: 'assistant',
          tool_calls: [
            {
              index: 0,
              id: 'call_tabs',
              type: 'function',
              function: { name, arguments: '{}' },
            },
          ],
        });
        send({}, 'tool_calls');
      }
      res.end('data: [DONE]\n\n');
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const modelURL = `http://127.0.0.1:${server.address().port}/v1`;
    fs.writeFileSync(
      path.join(root, 'mcp.json'),
      JSON.stringify({ port: 0, privateDataDisclosed: false }),
    );
    mcp = createMCPController({
      filename: path.join(root, 'mcp.json'),
      stop: () => {},
      changed: () => {},
      execute: async (name, args, signal, context) => {
        contexts.push({ name, ...context });
        return [
          {
            id: 'fixture-tab',
            title: 'Local fixture',
            url: 'http://localhost/fixture',
          },
        ];
      },
    });
    await mcp.ready;
    const socket = require('node:net').createServer();
    await new Promise((r) => socket.listen(0, '127.0.0.1', r));
    const port = socket.address().port;
    await new Promise((r) => socket.close(r));
    const status = await mcp.update({ enabled: true, port });
    if (!status.running) throw new Error(JSON.stringify(status));
    connection = mcp.managedConnection('chat:fixture');
    engine = new AIOpenCode({
      request: async (url, init) => {
        const r = await fetch(url, init);
        if (url.endsWith('/message')) {
          const data = await r.clone().json();
          if (data.info?.error)
            console.log(
              'Synthetic model error:',
              JSON.stringify(data.info.error),
            );
        }
        return r;
      },
      configuration: {
        provider: {
          'kudium-fixture': {
            npm: '@ai-sdk/openai-compatible',
            name: 'Kudium fixture',
            options: { baseURL: modelURL, apiKey: 'synthetic-test-only' },
            models: {
              fixture: {
                name: 'Fixture',
                tool_call: true,
                limit: { context: 32768, output: 4096 },
              },
            },
          },
        },
      },
    });
    assert((await engine.models()).includes('kudium-fixture/fixture'));
    const input = {
      project: {
        groupId: 'fixture',
        root: fs.realpathSync(root),
        name: 'Fixture',
      },
      chatId: 'fixture',
      model: 'kudium-fixture/fixture',
      prompt:
        'List browser tabs using list_tabs, then say Browser tabs verified.',
      system: 'Use only the supplied Kudium MCP tools.',
      connection: connection.connection,
      signal: AbortSignal.timeout(45000),
      onText: () => {},
      onStatus: () => {},
    };
    assert.equal(await engine.run(input), 'Browser tabs verified.');
    assert(
      contexts.some(
        (c) =>
          c.name === 'list_tabs' && c.managedControllerId === 'chat:fixture',
      ),
    );
    assert(requests.some((r) => r.messages?.some((m) => m.role === 'tool')));
    assert(
      requests.every(
        (r) =>
          !(r.tools || []).some((t) =>
            ['bash', 'read', 'write', 'edit'].includes(t.function?.name),
          ),
      ),
    );
    console.log(
      'PASS installed OpenCode: model discovery, streamed reply, real MCP tool call, chat controller identity, native tools disabled.',
    );
  } finally {
    connection?.dispose();
    engine?.dispose();
    await mcp?.dispose();
    await new Promise((r) => (server ? server.close(r) : r()));
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
