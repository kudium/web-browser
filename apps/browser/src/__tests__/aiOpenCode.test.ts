/** @jest-environment node */
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import {
  AIOpenCode,
  openCodeModels,
  openCodePermissions,
  openCodeFailure,
  readOpenCodeEvents,
} from '../main/aiOpenCode';
import { openCodeModel } from '../browser/aiEngines';

test('provider failures explain the next step without exposing secrets or response bodies', () => {
  expect(
    openCodeFailure(
      {
        name: 'APIError',
        data: {
          statusCode: 400,
          message: 'Upstream request failed: Model is unavailable.',
        },
      },
      'opencode/tidepool-alpha-free',
    ),
  ).toBe(
    'OpenCode model opencode/tidepool-alpha-free is unavailable. Choose another model in the chat picker.',
  );
  expect(
    openCodeFailure(
      { data: { statusCode: 401, message: 'Bearer secret' } },
      'provider/model',
    ),
  ).toContain('Sign in');
  expect(
    openCodeFailure({ data: { statusCode: 429 } }, 'provider/model'),
  ).toContain('rate limit');
  expect(
    openCodeFailure({ data: { statusCode: 503 } }, 'provider/model'),
  ).toContain('temporarily unavailable');
  expect(
    openCodeFailure(
      { data: { statusCode: 400, message: 'private response' } },
      'provider/model',
    ),
  ).not.toContain('private response');
});

jest.mock('node:child_process', () => ({
  spawn: jest.fn(() => {
    const child: any = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdout.resume = jest.fn();
    child.stderr.resume = jest.fn();
    child.kill = jest.fn(() => {
      setImmediate(() => child.emit('exit', 0));
    });
    setImmediate(() =>
      child.stdout.emit(
        'data',
        Buffer.from('opencode server listening on http://127.0.0.1:49999'),
      ),
    );
    return child;
  }),
}));

test('OpenCode metadata exposes only connected model IDs, never credentials', () => {
  const models = openCodeModels({
    connected: ['fixture'],
    all: [
      { id: 'fixture', key: 'secret', models: { 'model/one': {} } },
      { id: 'offline', models: { two: {} } },
    ],
  });
  expect(models).toEqual(['fixture/model/one']);
  expect(openCodeModel(models[0])).toEqual({
    providerID: 'fixture',
    modelID: 'model/one',
  });
  expect(() => openCodeModel('invalid')).toThrow();
  expect(openCodePermissions('kudium_one')).toEqual([
    { permission: '*', pattern: '*', action: 'deny' },
    { permission: 'kudium_one_*', pattern: '*', action: 'allow' },
  ]);
});

test('the full provider catalog can exceed 8 MiB without exposing metadata or credentials', async () => {
  const payload = {
    connected: ['fixture'],
    all: [
      {
        id: 'fixture',
        models: { one: {} },
        metadata: 'x'.repeat(9 * 1024 * 1024),
        key: 'private',
      },
    ],
  };
  const engine = new AIOpenCode({
    request: async () => Response.json(payload),
  });
  try {
    expect(await engine.models()).toEqual(['fixture/one']);
  } finally {
    engine.dispose();
  }
});

test('oversized provider catalogs are rejected with the correct limit and the stream cancelled', async () => {
  const cancel = jest.fn();
  const engine = new AIOpenCode({
    request: async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array(33 * 1024 * 1024));
          },
          cancel,
        }),
      ),
  });
  try {
    await expect(engine.models()).rejects.toThrow(
      'model catalog exceeds the 32 MiB',
    );
    expect(cancel).toHaveBeenCalled();
  } finally {
    engine.dispose();
  }
});

test('SSE handles fragmented Unicode and CRLF with bounded frames', async () => {
  const bytes = new TextEncoder().encode('data: {"text":"hello 😀"}\r\n\r\n');
  const received: any[] = [];
  const response = new Response(
    new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    }),
  );
  await readOpenCodeEvents(response, new AbortController().signal, (event) =>
    received.push(event),
  );
  expect(received).toEqual([{ text: 'hello 😀' }]);
});

test('a managed session streams replies, disables native tools, reuses history and disconnects MCP', async () => {
  const calls: Array<{ route: string; body: any; directory: string | null }> =
    [];
  let stream: ReadableStreamDefaultController<Uint8Array>;
  const send = (event: unknown) =>
    stream.enqueue(
      new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`),
    );
  const request: any = async (url: string, init: RequestInit) => {
    const route = new URL(url).pathname;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({
      route,
      body,
      directory: new URL(url).searchParams.get('directory'),
    });
    if (route === '/provider')
      return Response.json({
        all: [{ id: 'fixture', key: 'private', models: { one: {} } }],
        connected: ['fixture'],
      });
    if (route === '/event')
      return new Response(
        new ReadableStream({
          start(controller) {
            stream = controller;
          },
        }),
      );
    if (route === '/session') return Response.json({ id: 'ses_fixture' });
    if (route.endsWith('/message')) {
      send({
        type: 'message.updated',
        properties: {
          info: { id: 'msg_one', sessionID: 'ses_fixture', role: 'assistant' },
        },
      });
      send({
        type: 'message.part.updated',
        properties: {
          sessionID: 'ses_fixture',
          part: {
            id: 'part_one',
            messageID: 'msg_one',
            type: 'text',
            text: 'Hello',
          },
        },
      });
      return Response.json({
        info: { role: 'assistant' },
        parts: [{ type: 'text', text: 'Hello' }],
      });
    }
    return Response.json({});
  };
  const engine = new AIOpenCode({ request });
  const text: string[] = [];
  const input = {
    project: { groupId: 'group', root: '/linked/project', name: 'Project' },
    chatId: 'one',
    model: 'fixture/one',
    prompt: 'hello',
    system: 'trusted',
    history: [{ role: 'user', content: 'prior' }],
    connection: {
      url: 'http://127.0.0.1:1234/mcp',
      headers: { Authorization: 'Bearer synthetic' },
    },
    signal: new AbortController().signal,
    onText: (value: string) => text.push(value),
    onStatus: () => {},
  };
  try {
    expect(await engine.models()).toEqual(['fixture/one']);
    await engine.models();
    expect(calls.filter((c) => c.route === '/provider')).toHaveLength(1);
    expect(await engine.run(input)).toBe('Hello');
    expect(await engine.run(input)).toBe('Hello');
    expect(text).toContain('Hello');
    expect(
      calls
        .filter((c) => c.route !== '/provider')
        .every((c) => c.directory === '/linked/project'),
    ).toBe(true);
    await expect(
      engine.run({ ...input, project: { ...input.project, groupId: 'other' } }),
    ).rejects.toThrow('belongs to');
    expect(calls.filter((c) => c.route === '/session')).toHaveLength(1);
    const messages = calls.filter((c) => c.route.endsWith('/message'));
    expect(messages[0].body.tools).toBeUndefined();
    expect(
      calls.find((c) => c.route === '/session')!.body.permission[0].action,
    ).toBe('deny');
    expect(messages[0].body.system).toContain('Prior chat context');
    expect(messages[1].body.system).not.toContain('Prior chat context');
    expect(calls.filter((c) => c.route.endsWith('/disconnect'))).toHaveLength(
      2,
    );
  } finally {
    engine.dispose();
  }
});

test('Stop aborts the OpenCode session and detaches its browser connection', async () => {
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  const routes: string[] = [];
  const request: any = async (url: string, init: RequestInit) => {
    const route = new URL(url).pathname;
    routes.push(route);
    if (route === '/session') return Response.json({ id: 'ses_stop' });
    if (route === '/event')
      return new Response(new ReadableStream({ start() {} }));
    if (route.endsWith('/message')) {
      started();
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener(
          'abort',
          () => reject(init.signal!.reason),
          { once: true },
        );
      });
    }
    return Response.json({});
  };
  const engine = new AIOpenCode({ request });
  const controller = new AbortController();
  try {
    const pending = engine.run({
      project: { groupId: 'group', root: '/linked/project', name: 'Project' },
      chatId: 'stop',
      model: 'fixture/one',
      prompt: 'hello',
      system: 'trusted',
      connection: { url: 'http://127.0.0.1:1234/mcp', headers: {} },
      signal: controller.signal,
      onText: () => {},
      onStatus: () => {},
    });
    await ready;
    controller.abort(new Error('Stopped'));
    await expect(pending).rejects.toThrow('Stopped');
    expect(routes).toContain('/session/ses_stop/abort');
    expect(routes.some((route) => route.endsWith('/disconnect'))).toBe(true);
  } finally {
    engine.dispose();
  }
});

(process.platform === 'darwin' ? test : test.skip)(
  'isolated OpenCode launches outside its state directories with only the selected Ollama model',
  async () => {
    const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'oc-test-')),
    );
    const engine = new AIOpenCode({
      executable: '/bin/echo',
      configuration: { provider: {} },
      request: async (url) => {
        const route = new URL(String(url));
        expect(route.searchParams.get('directory')).toBe(root);
        if (route.pathname === '/event') return new Response('');
        if (route.pathname === '/session')
          return Response.json({ id: 'ses_local' });
        if (route.pathname.endsWith('/message'))
          return Response.json({ parts: [{ type: 'text', text: 'ok' }] });
        return Response.json({});
      },
    });
    try {
      for (const model of ['one:latest', 'two:latest']) {
        expect(
          await engine.run({
            project: {
              root,
              groupId: 'kudium:browser',
              managed: true,
              name: 'Kudium Workspace',
            },
            chatId: 'local',
            model: 'ollama/' + model,
            prompt: 'hello',
            system: 'test',
            connection: { url: 'http://127.0.0.1:1234/mcp', headers: {} },
            signal: new AbortController().signal,
            onText: () => {},
            onStatus: () => {},
          }),
        ).toBe('ok');
        const options = (spawn as jest.Mock).mock.calls.at(-1)[2];
        expect(fs.realpathSync(options.cwd)).not.toBe(options.env.HOME);
        expect(fs.readdirSync(options.cwd)).toEqual([]);
        const config = JSON.parse(options.env.OPENCODE_CONFIG_CONTENT);
        expect(Object.keys(config.provider.ollama.models)).toEqual([model]);
        expect(config.permission['*']).toBe('deny');
      }
    } finally {
      engine.dispose();
      fs.rmSync(root, { recursive: true, force: true });
    }
  },
);
