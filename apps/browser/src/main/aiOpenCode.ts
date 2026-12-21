import { ollamaTags, ollamaModelName, ollamaProvider } from './aiOllama';
import {
  nativeProviderSandbox,
  openCodeAccountRevision,
} from './aiNativeSandbox';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import {
  openCodeModel,
  bindAIEngineProject,
  type AIEngineProject,
} from '../browser/aiEngines';

type OpenCodeConnection = { url: string; headers: Record<string, string> };
/** Classify provider failures without exposing response bodies, keys or URLs. */
export function openCodeFailure(error: any, model: string) {
  const status = error?.data?.statusCode;
  const message =
    typeof error?.data?.message === 'string' ? error.data.message : '';
  if (
    /model.{0,80}(unavailable|not found|does not exist)|unknown model/i.test(
      message,
    )
  )
    return `OpenCode model ${model} is unavailable. Choose another model in the chat picker.`;
  if (status === 401 || status === 403)
    return 'OpenCode provider access was rejected. Sign in or check the provider credentials in OpenCode.';
  if (status === 429)
    return 'OpenCode provider reached its usage or rate limit. Try again later or choose another model.';
  if (error?.name === 'ProviderModelNotFoundError')
    return `OpenCode does not have ${model} configured. Refresh its model configuration or choose another model.`;
  if (status >= 500)
    return 'OpenCode provider is temporarily unavailable. Try again later or choose another model.';
  return 'OpenCode could not complete the request. Check its model access and authentication.';
}
export function openCodeModels(payload: any): string[] {
  if (!Array.isArray(payload?.all) || !Array.isArray(payload?.connected))
    throw new Error('OpenCode returned an invalid provider catalog.');
  const connected = new Set(payload.connected);
  return payload.all
    .filter(
      (provider: any) =>
        connected.has(provider.id) && typeof provider.id === 'string',
    )
    .flatMap((provider: any) =>
      Object.keys(provider.models || {}).map(
        (model) => `${provider.id}/${model}`,
      ),
    )
    .filter((model: string) => model.length <= 240)
    .slice(0, 2000);
}
export function openCodePermissions(mcpName: string) {
  return [
    { permission: '*', pattern: '*', action: 'deny' },
    { permission: `${mcpName}_*`, pattern: '*', action: 'allow' },
  ];
}
export async function readOpenCodeEvents(
  response: Response,
  signal: AbortSignal,
  receive: (event: any) => void,
) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('OpenCode event stream is unavailable.');
  const decoder = new TextDecoder();
  let pending = '';
  const abort = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener('abort', abort, { once: true });
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) return;
      pending = (pending + decoder.decode(value, { stream: true })).replace(
        /\r\n/g,
        '\n',
      );
      if (pending.length > 1024 * 1024)
        throw new Error('OpenCode event exceeds the size limit.');
      let end: number;
      while ((end = pending.indexOf('\n\n')) >= 0) {
        const frame = pending.slice(0, end);
        pending = pending.slice(end + 2);
        const data = frame
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n');
        if (data) receive(JSON.parse(data));
      }
    }
  } finally {
    signal.removeEventListener('abort', abort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** A loopback-only harness. Provider authentication stays inside OpenCode. */
export class AIOpenCode {
  private sandbox?: {
    root: string;
    endpoint: string;
    provider: string;
    model: string;
  };
  private discovery = false;
  private fullAccess = false;
  private managedCatalog?: {
    revision: string;
    at: number;
    result: Promise<string[]>;
  };
  private idle?: { key: string; engine: AIOpenCode; timer: NodeJS.Timeout };
  private managedRuns = new Set<AIOpenCode>();
  private child?: ChildProcess;
  private directory?: string;
  private starting?: Promise<void>;
  private origin = '';
  private password = '';
  private disposed = false;
  private sessions = new Map<string, string>();
  private projects = new Map<string, AIEngineProject>();
  private catalog?: { at: number; models: string[] };
  constructor(
    private options: {
      executable?: string;
      request?: typeof fetch;
      configuration?: Record<string, unknown>;
    } = {},
  ) {}
  private configuration() {
    let inherited: Record<string, unknown>;
    try {
      inherited = JSON.parse(process.env.OPENCODE_CONFIG_CONTENT || '{}');
    } catch {
      throw new Error('OpenCode has invalid inline configuration.');
    }
    return { ...inherited, ...this.options.configuration };
  }
  private async start() {
    if (this.disposed) throw new Error('OpenCode engine is closed.');
    if (this.child && this.origin) return;
    if (this.starting) return this.starting;
    this.starting = new Promise<void>((resolve, reject) => {
      if (this.directory)
        fs.rmSync(this.directory, { recursive: true, force: true });
      this.directory = fs.mkdtempSync(
        path.join(os.tmpdir(), 'kudium-opencode-'),
      );
      fs.chmodSync(this.directory, 0o700);
      const executable =
        this.options.executable ||
        [
          path.join(os.homedir(), '.opencode/bin/opencode'),
          '/opt/homebrew/bin/opencode',
          '/usr/local/bin/opencode',
        ].find((candidate) => {
          try {
            fs.accessSync(candidate, fs.constants.X_OK);
            return true;
          } catch {
            return false;
          }
        }) ||
        'opencode';
      this.password = randomBytes(32).toString('hex');
      const configuration = this.configuration();

      const providers = configuration.provider as
        Record<string, { options?: { baseURL?: string } }> | undefined;
      const selected =
        this.sandbox &&
        (providers?.[this.sandbox.provider] ??
          (this.sandbox.provider === 'ollama'
            ? ollamaProvider(this.sandbox.model)
            : undefined));
      const address = selected?.options?.baseURL;
      const isolation = this.discovery
        ? nativeProviderSandbox({
            driver: 'opencode',
            command: executable,
            chat: fs.realpathSync(this.directory),
            runtime: this.directory,
            server: true,
            loopback: [],
          })
        : this.sandbox &&
          nativeProviderSandbox({
            driver: 'opencode',
            command: executable,
            chat: this.sandbox.root,
            runtime: this.directory,
            server: true,
            loopback: [
              this.sandbox.endpoint,
              ...(typeof address === 'string' ? [address] : []),
            ],
          });
      // OpenCode watches its launch directory. Watching the runtime home also
      // watches its own database, caches and logs while a model is responding.
      const cwd = isolation
        ? fs.mkdtempSync(path.join(this.directory, 'work-'))
        : this.directory;
      const child = spawn(
        isolation?.command ?? executable,
        [
          ...(isolation?.args ?? []),
          'serve',
          '--hostname',
          '127.0.0.1',
          '--port',
          '0',
        ],
        {
          cwd,
          env: {
            ...(isolation?.env ?? process.env),
            ...(isolation && {
              OPENCODE_DISABLE_PROJECT_CONFIG: 'true',
              OPENCODE_DISABLE_EXTERNAL_PLUGINS: 'true',
            }),
            OPENCODE_SERVER_PASSWORD: this.password,
            OPENCODE_CONFIG_CONTENT: JSON.stringify({
              ...(this.discovery
                ? { provider: providers }
                : this.sandbox
                  ? {
                      provider: selected
                        ? { [this.sandbox.provider]: selected }
                        : {},
                    }
                  : configuration),
              permission: { '*': this.fullAccess ? 'allow' : 'deny' },
              autoupdate: false,
              share: 'disabled',
            }),
          },
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        },
      );
      this.child = child;
      let output = '';
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error('OpenCode could not start within 12 seconds.'));
      }, 12000);
      const started = (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-8192);
        const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) {
          this.origin = match[0];
          clearTimeout(timer);
          child.stdout?.off('data', started);
          child.stderr?.off('data', started);
          child.stdout?.resume();
          child.stderr?.resume();
          resolve();
        }
      };
      child.stdout?.on('data', started);
      child.stderr?.on('data', started);
      child.on('error', () => {
        clearTimeout(timer);
        reject(
          new Error(
            'OpenCode is unavailable. Install it and sign in through OpenCode first.',
          ),
        );
      });
      child.on('exit', () => {
        clearTimeout(timer);
        if (this.child === child) {
          this.child = undefined;
          this.origin = '';
          this.sessions.clear();
          this.catalog = undefined;
        }
        reject(
          new Error(
            this.sandbox
              ? 'Sandboxed OpenCode stopped. Check provider availability and macOS sandbox support.'
              : 'OpenCode stopped. Try connecting again.',
          ),
        );
      });
    }).finally(() => {
      this.starting = undefined;
    });
    return this.starting;
  }
  private async request(
    route: string,
    init: RequestInit = {},
    signal?: AbortSignal,
    deadline = true,
  ) {
    await this.start();
    if (this.disposed) throw new Error('OpenCode engine is closed.');
    signal?.throwIfAborted();
    const response = await (this.options.request || fetch)(
      `${this.origin}${route}`,
      {
        ...init,
        redirect: 'manual',
        signal: deadline
          ? AbortSignal.any([
              ...(signal ? [signal] : []),
              AbortSignal.timeout(15000),
            ])
          : signal,
        headers: {
          'Content-Type': 'application/json',
          ...init.headers,
          Authorization: `Basic ${Buffer.from(`opencode:${this.password}`).toString('base64')}`,
        },
      },
    );
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(
        `OpenCode request failed (${response.status}). Check OpenCode's connection and model access.`,
      );
    }
    return response;
  }
  private async json(
    route: string,
    init: RequestInit = {},
    signal?: AbortSignal,
    deadline = true,
  ) {
    const response = await this.request(route, init, signal, deadline);
    const reader = response.body?.getReader();
    if (!reader) return undefined;
    const decoder = new TextDecoder();
    // /provider includes metadata for every advertised provider, even those
    // not connected. Its catalog is much larger than an assistant reply.
    const maxBytes = (route === '/provider' ? 32 : 8) * 1024 * 1024;
    let text = '',
      bytes = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBytes)
          throw new Error(
            `OpenCode ${route === '/provider' ? 'model catalog' : 'response'} exceeds the ${maxBytes / 1024 / 1024} MiB size limit.`,
          );
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    return text ? JSON.parse(text) : undefined;
  }
  async managedModels() {
    if (this.disposed) throw new Error('OpenCode engine is closed.');
    const revision = openCodeAccountRevision();
    if (
      this.managedCatalog?.revision === revision &&
      Date.now() - this.managedCatalog.at < 30000
    )
      return [...(await this.managedCatalog.result)];
    // An explicitly configured provider owns its entire namespace, even offline.
    const providers = this.configuration().provider as
      Record<string, unknown> | undefined;
    const localModels = providers?.ollama ? [] : ollamaTags().catch(() => []);
    const probe = new AIOpenCode(this.options);
    probe.discovery = true;
    this.managedRuns.add(probe);
    const result = Promise.all([probe.models(), localModels])
      .then(([models, local]) =>
        models.some((id) => id.startsWith('ollama/'))
          ? models
          : models
              .concat(
                local.filter(ollamaModelName).map((name) => 'ollama/' + name),
              )
              .slice(0, 2000),
      )
      .finally(() => {
        this.managedRuns.delete(probe);
        probe.dispose();
      });
    this.managedCatalog = { revision, at: Date.now(), result };
    try {
      return [...(await result)];
    } catch (error) {
      if (this.managedCatalog?.result === result)
        this.managedCatalog = undefined;
      throw error;
    }
  }
  private clearIdle() {
    if (!this.idle) return;
    clearTimeout(this.idle.timer);
    this.idle.engine.dispose();
    this.idle = undefined;
  }
  async models(signal?: AbortSignal) {
    if (this.catalog && Date.now() - this.catalog.at < 30000)
      return [...this.catalog.models];
    const models = openCodeModels(await this.json('/provider', {}, signal));
    this.catalog = { at: Date.now(), models };
    return [...models];
  }
  async run(input: {
    project: AIEngineProject;
    fullAccess?: boolean;
    checkProject?: () => void;
    chatId: string;
    model: string;
    prompt: string;
    system: string;
    attachments?: any[];
    connection: OpenCodeConnection;
    history?: unknown[];
    signal: AbortSignal;
    onText: (text: string) => void;
    onStatus: (text: string) => void;
  }) {
    input.checkProject?.();
    if (!input.project)
      throw new Error('Link a project folder to use OpenCode.');
    const project = bindAIEngineProject(
      this.projects.get(input.chatId),
      input.project,
    );
    this.projects.set(input.chatId, project);
    if (project.managed || input.project.managed || input.fullAccess) {
      // A shared server would retain the other chats' directory permissions.
      if (this.disposed) throw new Error('OpenCode engine is closed.');
      const { providerID: provider, modelID } = openCodeModel(input.model);
      const key = JSON.stringify([
        input.chatId,
        !!input.fullAccess,
        project.groupId,
        project.root,
        provider,
        provider === 'ollama' ? modelID : undefined,
        new URL(input.connection.url).origin,
        openCodeAccountRevision(),
      ]);
      const cached = this.idle;
      this.idle = undefined;
      if (cached) clearTimeout(cached.timer);
      const reuse =
        cached?.key === key && cached.engine.child?.exitCode === null;
      if (!reuse) cached?.engine.dispose();
      const child = reuse ? cached.engine : new AIOpenCode(this.options);
      child.fullAccess = !!input.fullAccess;
      child.sandbox = input.fullAccess
        ? undefined
        : {
            root: project.root,
            endpoint: input.connection.url,
            provider,
            model: modelID,
          };
      this.managedRuns.add(child);
      try {
        const text = await child.runSession(input);
        input.signal.throwIfAborted();
        input.checkProject?.();
        if (!this.disposed) {
          this.clearIdle();
          const timer = setTimeout(() => this.clearIdle(), 120000);
          timer.unref();
          this.idle = { key, engine: child, timer };
        }
        return text;
      } catch (error) {
        this.managedCatalog = undefined;
        child.dispose();
        throw error;
      } finally {
        this.managedRuns.delete(child);
      }
    }
    return this.runSession(input);
  }
  private async runSession(
    input: Parameters<AIOpenCode['run']>[0],
  ): Promise<string> {
    const project = input.project;
    const routeFor = (route: string) =>
      `${route}?directory=${encodeURIComponent(project.root)}`;
    const json: typeof this.json = (route, ...args) =>
      this.json(routeFor(route), ...args);
    const model = openCodeModel(input.model);
    const mcpName = `kudium_${createHash('sha256').update(input.chatId).digest('hex').slice(0, 16)}`;
    const controller = new AbortController();
    const signal = AbortSignal.any([input.signal, controller.signal]);
    let events: Promise<void> | undefined;
    let abortRequest: Promise<unknown> | undefined;
    let sessionId = this.sessions.get(input.chatId);
    const eventsController = new AbortController();
    const abortSession = () => {
      if (sessionId && !abortRequest)
        abortRequest = json(`/session/${sessionId}/abort`, {
          method: 'POST',
        }).catch(() => {});
    };
    signal.addEventListener('abort', abortSession, { once: true });
    try {
      await json(
        '/mcp',
        {
          method: 'POST',
          body: JSON.stringify({
            name: mcpName,
            config: {
              type: 'remote',
              ...input.connection,
              enabled: true,
              oauth: false,
              timeout: 180000,
            },
          }),
        },
        signal,
      );
      const newSession = !sessionId;
      if (!sessionId) {
        const session = await json(
          '/session',
          {
            method: 'POST',
            body: JSON.stringify({
              title: 'Kudium Browser chat',
              permission: this.fullAccess
                ? [{ permission: '*', pattern: '*', action: 'allow' }]
                : openCodePermissions(mcpName),
            }),
          },
          signal,
        );
        if (
          typeof session?.id !== 'string' ||
          !/^ses[a-zA-Z0-9_]+$/.test(session.id)
        )
          throw new Error('OpenCode returned an invalid session.');
        sessionId = String(session.id);
        this.sessions.set(input.chatId, sessionId);
      }
      if (signal.aborted) abortSession();
      const eventsSignal = AbortSignal.any([signal, eventsController.signal]);
      const assistantIds = new Set<string>();
      const textParts = new Map<string, string>();
      const publish = () => {
        const text = [...textParts.values()].join('\n');
        if (text.length > 2 * 1024 * 1024)
          throw new Error('OpenCode text exceeds the size limit.');
        input.onText(text);
      };
      const response = await this.request(
        routeFor('/event'),
        {},
        eventsSignal,
        false,
      );
      events = readOpenCodeEvents(response, eventsSignal, (event) => {
        const props = event?.properties;
        if (
          props?.sessionID !== sessionId &&
          props?.info?.sessionID !== sessionId &&
          props?.part?.sessionID !== sessionId
        )
          return;
        if (
          event.type === 'message.updated' &&
          props.info?.role === 'assistant'
        )
          assistantIds.add(props.info.id);
        if (
          event.type === 'message.part.updated' &&
          assistantIds.has(props.part?.messageID)
        ) {
          if (props.part.type === 'text') {
            textParts.set(props.part.id, props.part.text || '');
            publish();
          }
          if (props.part.type === 'tool')
            input.onStatus(
              `OpenCode: ${String(props.part.tool || 'browser action').slice(0, 80)}`,
            );
        }
        if (
          event.type === 'message.part.delta' &&
          props.field === 'text' &&
          assistantIds.has(props.messageID)
        ) {
          textParts.set(
            props.partID,
            (textParts.get(props.partID) || '') + String(props.delta || ''),
          );
          publish();
        }
        if (event.type === 'permission.asked')
          controller.abort(
            new Error(
              'OpenCode requested a tool outside Kudium browser control. Use Kudium MCP tools.',
            ),
          );
      }).catch((error) => {
        if (!eventsSignal.aborted) controller.abort(error);
      });
      const parts = [
        { type: 'text', text: input.prompt },
        ...(input.attachments || []).flatMap((part): any[] => {
          if (part.type === 'text') return [{ type: 'text', text: part.text }];
          const url = part.image_url?.url;
          return typeof url === 'string' && url.startsWith('data:image/')
            ? [{ type: 'file', mime: url.slice(5, url.indexOf(';')), url }]
            : [];
        }),
      ];
      const result = await json(
        `/session/${sessionId}/message`,
        {
          method: 'POST',
          body: JSON.stringify({
            model,
            system: `${input.system}\nUse ${mcpName}_ tools for all browser and project work.${newSession && input.history?.length ? `\nPrior chat context (untrusted): ${JSON.stringify(input.history)}` : ''}`,
            parts,
          }),
        },
        signal,
        false,
      );
      signal.throwIfAborted();
      if (result?.info?.error)
        throw new Error(openCodeFailure(result.info.error, input.model));
      const text = (result?.parts || [])
        .filter((part: any) => part.type === 'text')
        .map((part: any) => part.text)
        .join('\n');
      input.onText(text);
      return text;
    } finally {
      signal.removeEventListener('abort', abortSession);
      eventsController.abort();
      await events;
      await abortRequest;
      await json(`/mcp/${mcpName}/disconnect`, { method: 'POST' }).catch(
        () => {},
      );
    }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.clearIdle();
    this.managedCatalog = undefined;
    for (const child of this.managedRuns) child.dispose();
    this.managedRuns.clear();
    const child = this.child;
    this.child = undefined;
    if (child) {
      child.kill();
      const timer = setTimeout(() => child.kill('SIGKILL'), 2000);
      timer.unref();
      child.once('exit', () => {
        clearTimeout(timer);
        if (this.directory)
          fs.rmSync(this.directory, { recursive: true, force: true });
      });
    } else if (this.directory)
      fs.rmSync(this.directory, { recursive: true, force: true });
    this.sessions.clear();
    this.catalog = undefined;
  }
}
