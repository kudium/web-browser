// Opt-in installed T3 and signed-in provider inference against a synthetic MCP.
// Creates and deletes only this test's private T3 project. No website mutations.
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  net = require('node:net'),
  assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-t3-installed-chat-'),
);
let engine, mcp, connection;
(async () => {
  require('esbuild').buildSync({
    stdin: {
      contents:
        "export {AIT3} from './src/main/aiT3';export {createMCPController} from './src/main/mcp';export {t3LocalAccess,T3Rpc,t3Revoke} from './src/main/aiT3Transport';",
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: 'node',
    packages: 'external',
    outfile: path.join(root, 'adapter.cjs'),
  });
  const { AIT3, createMCPController, t3LocalAccess, T3Rpc, t3Revoke } = require(
    path.join(root, 'adapter.cjs'),
  );
  const contexts = [];
  let cancelRun;
  const socket = net.createServer();
  await new Promise((r) => socket.listen(0, '127.0.0.1', r));
  const port = socket.address().port;
  await new Promise((r) => socket.close(r));
  fs.writeFileSync(
    path.join(root, 'mcp.json'),
    JSON.stringify({ port, privateDataDisclosed: false }),
  );
  mcp = createMCPController({
    filename: path.join(root, 'mcp.json'),
    stop: () => {},
    changed: () => {},
    execute: async (name, args, signal, context) => {
      assert.equal(name, 'list_tabs');
      contexts.push({ name, controller: context.managedControllerId });
      cancelRun?.abort();
      return [
        {
          id: 'fixture-tab',
          title: 'Kudium engine fixture',
          url: 'https://example.test/fixture',
        },
      ];
    },
  });
  await mcp.ready;
  const status = await mcp.update({ enabled: true, port });
  assert(status.running);
  const filename = path.join(root, 'bindings.json');
  const managed = process.argv.includes('--managed');
  engine = new AIT3({
    filename,
    rpc: (access) => {
      const rpc = new T3Rpc(access);
      const call = rpc.call.bind(rpc);
      rpc.call = async (method, ...args) => {
        try {
          return await call(method, ...args);
        } catch (e) {
          if (method !== 'orchestration.subscribeThread')
            console.error('Failed RPC:', method);
          throw e;
        }
      };
      return rpc;
    },
  });
  const models = await engine.models();
  assert(
    models.includes(process.env.KUDIUM_T3_TEST_MODEL || 'codex/gpt-6.1-sol'),
  );
  connection = mcp.managedConnection('chat:installed-fixture');
  try {
    const originalProjectConfig = JSON.stringify({ mcpServers: {} });
    fs.writeFileSync(path.join(root, '.mcp.json'), originalProjectConfig);
    const input = {
      project: {
        managed,
        groupId: 'fixture-group',
        root: fs.realpathSync(root),
        name: 'Linked engine fixture',
      },
      chatId: 'installed-fixture',
      model: process.env.KUDIUM_T3_TEST_MODEL || 'codex/gpt-6.1-sol',
      prompt:
        'Call only the kudium-chat list_tabs MCP tool once, then reply with the tab title. Do not use any other tool.',
      system:
        'This is a synthetic engine integration check. The only task is to call the kudium-chat list_tabs MCP tool. Do not inspect files or use terminal tools.',
      mode: 'full',
      connection: connection.connection,
      signal: AbortSignal.timeout(120000),
      onText: () => {},
      onStatus: () => {},
      onRequest: async () => {
        throw new Error('Unexpected native approval in read-only engine test');
      },
    };
    for (let turn = 0; turn < 2; turn++) {
      if (turn) {
        connection.dispose();
        connection = mcp.managedConnection('chat:installed-fixture');
      }
      const text = await engine.run({
        ...input,
        prompt:
          input.prompt +
          ' This is fresh check ' +
          (turn + 1) +
          '. Call the tool now even if a previous turn already listed tabs.',
        connection: connection.connection,
      });
      assert(
        text.includes('Kudium engine fixture'),
        'Turn ' + (turn + 1) + ' returned ' + JSON.stringify(text),
      );
    }
    assert.equal(contexts.length, 2);
    assert(contexts.every((c) => c.controller === 'chat:installed-fixture'));
    connection.dispose();
    connection = mcp.managedConnection('chat:installed-fixture');
    cancelRun = new AbortController();
    cancelRun.signal.addEventListener('abort', () => connection.dispose(), {
      once: true,
    });
    await assert.rejects(
      engine.run({
        ...input,
        connection: connection.connection,
        signal: AbortSignal.any([
          cancelRun.signal,
          AbortSignal.timeout(120000),
        ]),
      }),
      /stopped/i,
    );
    assert.equal(contexts.length, 3);
    const binding = JSON.parse(fs.readFileSync(filename, 'utf8')).bindings[
      'installed-fixture'
    ];
    assert(
      !fs.existsSync(path.join(binding.workspaceRoot, '.codex/config.toml')),
    );
    assert.equal(
      fs.readFileSync(path.join(root, '.mcp.json'), 'utf8'),
      originalProjectConfig,
    );
    const projection = await engine.rpc.call(
      'orchestration.getThreadProjection',
      { threadId: binding.threadId },
    );
    assert(
      !projection.thread.worktreePath ||
        fs.realpathSync(projection.thread.worktreePath) === input.project.root,
      'Thread must execute in linked project root',
    );
    const settings = await engine.rpc.call('server.getSettings', {});
    const prefix =
      'kudium-chat-' +
      require('node:crypto')
        .createHash('sha256')
        .update('installed-fixture\0' + input.model.split('/')[0])
        .digest('hex')
        .slice(0, 16) +
      '-';
    assert(
      !Object.keys(settings.providerInstances || {}).some((id) =>
        id.startsWith(prefix),
      ),
      'Private provider must be removed after Stop',
    );

    console.log(
      'PASS installed T3: current model discovery, two signed-in provider turns, rotated private MCP credentials, controller scope, cancellation and credential-file cleanup.',
    );
  } finally {
    connection?.dispose();
    connection = undefined;
    await engine.dispose();
    engine = undefined;
    if (fs.existsSync(filename)) {
      const binding = JSON.parse(fs.readFileSync(filename, 'utf8')).bindings[
        'installed-fixture'
      ];
      if (binding) {
        let access, rpc;
        try {
          access = await t3LocalAccess();
          rpc = new T3Rpc(access);
          await rpc.call('projects.mutate', {
            type: 'project.delete',
            commandId: randomUUID(),
            projectId: binding.projectId,
            force: true,
          });
          if (binding.workspaceRoot)
            fs.rmSync(binding.workspaceRoot, { recursive: true, force: true });
        } finally {
          rpc?.dispose();
          if (access) await t3Revoke(access);
        }
      }
    }
  }
})()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    connection?.dispose();
    await engine?.dispose();
    await mcp?.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  });
