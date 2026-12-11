// Installed T3 Code in a disposable home. Checks real RPC contracts without starting inference.
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  net = require('node:net'),
  assert = require('node:assert/strict'),
  { spawn } = require('node:child_process'),
  { randomUUID } = require('node:crypto');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-t3-server-'));
let child, access, rpc;
(async () => {
  const socket = net.createServer();
  await new Promise((r) => socket.listen(0, '127.0.0.1', r));
  const port = socket.address().port;
  await new Promise((r) => socket.close(r));
  const binary =
    process.env.KUDIUM_T3_BINARY || path.join(os.homedir(), '.local/bin/t3');
  child = spawn(
    binary,
    [
      'serve',
      '--base-dir',
      root,
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--mode',
      'desktop',
      '--no-browser',
      root,
    ],
    { stdio: 'ignore', env: { ...process.env, T3CODE_HOME: root } },
  );
  const runtime = path.join(root, 'userdata/server-runtime.json');
  for (let i = 0; !fs.existsSync(runtime) && i < 300; i++) {
    if (child.exitCode !== null) throw new Error('Isolated T3 server exited');
    await new Promise((r) => setTimeout(r, 100));
  }
  assert(
    fs.existsSync(runtime),
    'T3 runtime must be available within 30 seconds',
  );
  require('esbuild').buildSync({
    entryPoints: ['src/main/aiT3Transport.ts'],
    bundle: true,
    platform: 'node',
    outfile: path.join(root, 'transport.cjs'),
  });
  const { t3LocalAccess, T3Rpc, t3Revoke } = require(
    path.join(root, 'transport.cjs'),
  );
  access = await t3LocalAccess(root, binary);
  rpc = new T3Rpc(access);
  const config = await rpc.call('server.getConfig', {});
  assert(Array.isArray(config.providers));
  const scopedMCP = Object.hasOwn(config.settings || {}, 'mcpServers');
  if (!scopedMCP) {
    require('esbuild').buildSync({
      entryPoints: ['src/main/aiT3.ts'],
      bundle: true,
      platform: 'node',
      outfile: path.join(root, 'engine.cjs'),
    });
    const { AIT3 } = require(path.join(root, 'engine.cjs'));
    const engine = new AIT3({
      access: async () => access,
      revoke: async () => {},
      rpc: () => rpc,
    });
    await assert.rejects(engine.models(), /Update T3 Code/);
    console.log(
      'PASS installed T3: authenticated provider discovery and clear refusal of this older build without scoped browser MCP. No threads or inference launched.',
    );
    return;
  }
  const created = await rpc.call('projects.createNew', {
    name: 'Kudium integration fixture',
  });
  assert(created.workspaceRoot.startsWith(root));
  const threadId = randomUUID(),
    projectId = created.projectId;
  if (scopedMCP) {
    await rpc.call('server.updateSettings', {
      patch: {
        projectSettingsOverrides: {
          [projectId]: {
            mcpServers: {
              'kudium-browser': {
                enabled: true,
                transport: {
                  type: 'http',
                  url: 'http://127.0.0.1:43187/mcp',
                  headers: [],
                },
              },
            },
          },
        },
      },
    });
    const settings = await rpc.call('server.getSettings', {});
    assert.equal(
      settings.projectSettingsOverrides[projectId]?.mcpServers?.[
        'kudium-browser'
      ]?.transport.url,
      'http://127.0.0.1:43187/mcp',
    );
  }
  const selection = { instanceId: 'codex', model: 'gpt-5.4' };
  const launch = await rpc.call('orchestration.launchThread', {
    commandId: randomUUID(),
    threadId,
    projectId,
    reuseExistingThread: false,
    title: 'Kudium fixture',
    modelSelection: selection,
    runtimeMode: 'full-access',
    interactionMode: 'default',
    workspaceStrategy: { type: 'root' },
  });
  assert.equal(launch.threadId, threadId);
  let snapshot;
  const streamController = new AbortController();
  const stream = rpc
    .call(
      'orchestration.subscribeThread',
      { threadId },
      streamController.signal,
      (value) => {
        if (value.kind === 'snapshot') snapshot = value.projection;
      },
    )
    .catch(() => {});
  for (let i = 0; !snapshot && i < 100; i++)
    await new Promise((r) => setTimeout(r, 20));
  assert.equal(snapshot.thread.id, threadId);
  await rpc.call('orchestration.dispatchCommand', {
    command: {
      commandId: randomUUID(),
      type: 'thread.runtime-mode.set',
      threadId,
      runtimeMode: 'approval-required',
    },
  });
  const projection = await rpc.call('orchestration.getThreadProjection', {
    threadId,
  });
  assert.equal(projection.thread.runtimeMode, 'approval-required');
  assert.equal(projection.runs.length, 0, 'No inference runs launched');
  streamController.abort();
  await stream;
  if (scopedMCP) {
    await rpc.call('server.updateSettings', {
      patch: { projectSettingsOverrides: { [projectId]: { mcpServers: {} } } },
    });
    const cleaned = await rpc.call('server.getSettings', {});
    assert.deepEqual(
      cleaned.projectSettingsOverrides[projectId]?.mcpServers || {},
      {},
    );
  }
  rpc.dispose();
  await t3Revoke(access, root);
  access = undefined;
  console.log(
    `PASS installed T3: local authentication, owned idle thread, projection stream and runtime mode. Scoped MCP ${scopedMCP ? 'verified' : 'absent, clear compatibility refusal verified'}. No inference.`,
  );
})()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    rpc?.dispose();
    if (access) {
      const { t3Revoke } = require(path.join(root, 'transport.cjs'));
      await t3Revoke(access, root);
    }
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([
        new Promise((r) => child.once('exit', r)),
        new Promise((r) => setTimeout(r, 5000)),
      ]);
      if (child.exitCode === null) child.kill('SIGKILL');
    }
    fs.rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  });
