import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { T3Rpc, t3LocalAccess, t3Revoke, type T3Access } from './aiT3Transport';
import { openCodeModel } from '../browser/aiEngines';

export type T3Provider = {
  id: string;
  label: string;
  models: string[];
  modes: string[];
};
export function t3Providers(config: any): T3Provider[] {
  if (!Array.isArray(config?.providers))
    throw new Error('T3 Code returned an incompatible provider catalog.');
  return config.providers
    .filter(
      (p: any) =>
        p.enabled &&
        p.installed &&
        p.status === 'ready' &&
        [
          'codex',
          'claudeAgent',
          'grok',
          'opencode',
          'antigravity',
          'kiro',
          'fx',
        ].includes(p.driver),
    )
    .filter(
      (p: any) =>
        !(
          p.driver === 'opencode' &&
          config.settings?.providerInstances?.[p.instanceId]?.config?.serverUrl
        ),
    )
    .map((p: any) => ({
      id: p.instanceId,
      label: String(p.displayName || p.instanceId).slice(0, 120),
      models: (p.models || [])
        .map((m: any) => m.slug)
        .filter((m: any) => typeof m === 'string' && m.length <= 240),
      modes:
        p.supportedRuntimeModes ||
        (['codex', 'claudeAgent', 'opencode'].includes(p.driver)
          ? ['approval-required', 'full-access']
          : ['approval-required']),
    }))
    .filter((p: T3Provider) => typeof p.id === 'string' && p.models.length > 0)
    .slice(0, 100);
}
export function t3ToolValue(result: any) {
  if (result?.isError)
    throw new Error(
      'T3 Code rejected this action. Check its connection permissions and provider setup.',
    );
  const value =
    result?.structuredContent ??
    result?.content?.find((p: any) => p.type === 'text')?.text;
  const parsed = typeof value === 'string' ? JSON.parse(value) : value;
  if (parsed?.code && parsed?.message)
    throw new Error(
      'T3 Code could not perform this action. Check its permissions and provider setup.',
    );
  return parsed;
}
type Binding = {
  threadId: string;
  projectId: string;
  environmentId: string;
  launched?: boolean;
};
export type T3NativeRequest = {
  id: string;
  type: 'approval' | 'question';
  prompt?: string;
  options?: Array<{ decision: string; label: string }>;
  questions?: Array<{
    id: string;
    question: string;
    options?: Array<{ label: string; description?: string; value?: string }>;
  }>;
};
export class AIT3 {
  private access?: T3Access;
  private rpc?: T3Rpc;
  private connecting?: Promise<void>;
  private disposed = false;
  private environmentId = '';
  private providers: T3Provider[] = [];
  private catalogAt = 0;
  private bindings: Record<string, Binding> = {};
  constructor(
    private options: {
      filename?: string;
      access?: () => Promise<T3Access>;
      revoke?: (access: T3Access) => Promise<void>;
      rpc?: (access: T3Access) => T3Rpc;
    } = {},
  ) {
    if (options.filename)
      try {
        const d = JSON.parse(fs.readFileSync(options.filename, 'utf8'));
        if (d.version === 1 && d.bindings && typeof d.bindings === 'object')
          Object.entries(d.bindings)
            .slice(-200)
            .forEach(([key, b]: [string, any]) => {
              if (
                typeof b?.threadId === 'string' &&
                typeof b.projectId === 'string' &&
                typeof b.environmentId === 'string'
              )
                this.bindings[key] = b;
            });
      } catch {}
  }
  private save() {
    if (this.options.filename) {
      const bounded = Object.fromEntries(
        Object.entries(this.bindings).slice(-200),
      );
      fs.writeFileSync(
        this.options.filename,
        JSON.stringify({ version: 1, bindings: bounded }),
        { mode: 0o600 },
      );
    }
  }
  private async ensure() {
    if (this.disposed) throw new Error('T3 Code engine is closed.');
    if (this.access && this.access.expiresAt > Date.now() + 60000 && this.rpc)
      return;
    if (this.connecting) return this.connecting;
    this.connecting = (async () => {
      await this.close();
      const access = await (this.options.access || t3LocalAccess)();
      if (this.disposed) {
        await (this.options.revoke || t3Revoke)(access);
        throw new Error('T3 Code engine is closed.');
      }
      this.access = access;
      this.rpc = this.options.rpc?.(access) || new T3Rpc(access);
      try {
        await this.rpc.connect();
        const config = await this.rpc.call('server.getConfig', {});
        if (!config?.settings || !Object.hasOwn(config.settings, 'mcpServers'))
          throw new Error(
            'Your installed T3 Code lacks scoped browser MCP support. Update T3 Code before using this engine.',
          );
        this.providers = t3Providers(config);
        this.catalogAt = Date.now();
        this.environmentId = access.environmentId || access.origin;
      } catch (error) {
        await this.close();
        throw error;
      }
    })().finally(() => {
      this.connecting = undefined;
    });
    return this.connecting;
  }
  private updateBrowserConnection(
    projectId: string,
    connection: { url: string; headers: Record<string, string> } | undefined,
    signal?: AbortSignal,
  ) {
    const mcpServers = connection
      ? {
          'kudium-browser': {
            enabled: true,
            transport: {
              type: 'http',
              url: connection.url,
              headers: Object.entries(connection.headers).map(
                ([name, value]) => ({ name, value, sensitive: false }),
              ),
            },
          },
        }
      : {};
    return this.rpc!.call(
      'server.updateSettings',
      {
        patch: {
          projectSettingsOverrides: {
            [projectId]: {
              mcpServers,
              enableAgentBrowserAccess: false,
              enableAgentDeviceAccess: false,
            },
          },
        },
      },
      signal,
    );
  }
  cachedProviders() {
    return this.providers.map((p) => ({
      ...p,
      models: [...p.models],
      modes: [...p.modes],
    }));
  }
  async models() {
    await this.ensure();
    if (Date.now() - this.catalogAt > 30000) {
      this.providers = t3Providers(
        await this.rpc!.call('server.getConfig', {}),
      );
      this.catalogAt = Date.now();
    }
    return this.providers
      .flatMap((p) => p.models.map((model) => `${p.id}/${model}`))
      .slice(0, 2000);
  }
  private dispatch(command: any, signal?: AbortSignal) {
    return this.rpc!.call(
      'orchestration.dispatchCommand',
      { command: { commandId: randomUUID(), ...command } },
      signal,
    );
  }
  async run(input: {
    chatId: string;
    model: string;
    prompt: string;
    system: string;
    history?: unknown[];
    attachments?: any[];
    connection: { url: string; headers: Record<string, string> };
    mode: string;
    signal: AbortSignal;
    onText: (text: string) => void;
    onStatus: (text: string) => void;
    onRequest: (request: T3NativeRequest) => Promise<Record<string, unknown>>;
  }) {
    await this.models();
    input.signal.throwIfAborted();
    const model = openCodeModel(input.model, 'T3 Code');
    const provider = this.providers.find(
      (p) => p.id === model.providerID && p.models.includes(model.modelID),
    );
    if (!provider)
      throw new Error(
        'This T3 Code model is unavailable or cannot receive Kudium browser tools. Choose another provider.',
      );
    const mode = input.mode === 'full' ? 'full-access' : 'approval-required';
    if (!provider.modes.includes(mode))
      throw new Error(
        `This T3 Code provider does not support ${mode}. Choose another provider.`,
      );
    let binding = this.bindings[input.chatId];
    const newBinding = !binding;
    if (binding && binding.environmentId !== this.environmentId)
      throw new Error(
        'This chat belongs to another T3 Code environment. Start a new Kudium chat.',
      );
    if (!binding) {
      const created = await this.rpc!.call('projects.createNew', {
        name: `Kudium chat ${input.chatId}`,
      });
      if (typeof created?.projectId !== 'string')
        throw new Error('T3 Code returned an incompatible project.');
      binding = {
        threadId: randomUUID(),
        projectId: created.projectId,
        environmentId: this.environmentId,
      };
      this.bindings[input.chatId] = binding;
      this.save();
    }
    const { threadId, projectId } = binding,
      mcpName = 'kudium-browser',
      messageId = randomUUID();
    const stopStream = new AbortController();
    let currentRunId: string | undefined,
      completed = false,
      dispatched = false,
      stream: Promise<unknown> | undefined;
    let resolveDone!: (text: string) => void,
      rejectDone!: (error: Error) => void;
    const done = new Promise<string>((resolve, reject) => {
      resolveDone = resolve;
      rejectDone = reject;
    });
    void done.catch(() => {});
    let ready!: (value: void) => void, notReady!: (error: Error) => void;
    const snapshotReady = new Promise<void>((resolve, reject) => {
      ready = resolve;
      notReady = reject;
    });
    void snapshotReady.catch(() => {});
    const textParts = new Map<string, string>(),
      requests = new Map<string, any>(),
      items = new Map<string, any>(),
      runs = new Map<string, any>(),
      sessions = new Set<string>(),
      handled = new Set<string>();
    let handling = Promise.resolve();
    const text = () => [...textParts.values()].join('\n');
    const handleRequests = () => {
      for (const request of requests.values()) {
        const item = items.get(request.id);
        if (
          request.status !== 'pending' ||
          handled.has(request.id) ||
          !currentRunId ||
          item?.runId !== currentRunId
        )
          continue;
        if (request.responseCapability?.type === 'not_resumable') {
          rejectDone(
            new Error(
              'This T3 Code request cannot resume here. Open its thread in T3 Code.',
            ),
          );
          continue;
        }
        handled.add(request.id);
        handling = handling
          .then(async () => {
            input.signal.throwIfAborted();
            const answer = await input.onRequest({
              id: request.id,
              type:
                item.type === 'user_input_request' ? 'question' : 'approval',
              prompt: item.prompt || item.reason,
              options: item.options,
              questions: item.questions,
            });
            input.signal.throwIfAborted();
            await this.dispatch(
              {
                type: 'runtime-request.respond',
                threadId,
                requestId: request.id,
                ...answer,
              },
              input.signal,
            );
            return undefined;
          })
          .catch((error) => rejectDone(error));
      }
    };
    const publish = () => {
      for (const item of items.values())
        if (item.runId === currentRunId && item.type === 'assistant_message')
          textParts.set(item.id || item.messageId, item.text || '');
      const value = text();
      if (value.length > 2 * 1024 * 1024)
        throw new Error('T3 Code response exceeds the size limit.');
      input.onText(value);
      handleRequests();
    };
    const runUpdate = (run: any) => {
      if (run?.threadId !== threadId) return;
      runs.set(run.id, run);
      // Match the exact dispatched message, including runs completed before the acknowledgement.
      if (run.userMessageId !== messageId) return;
      currentRunId = run.id;
      publish();
      input.onStatus(
        run.status === 'waiting'
          ? 'T3 Code needs your reply…'
          : 'T3 Code is working…',
      );
      if (run.status === 'completed') {
        completed = true;
        resolveDone(text());
      }
      if (
        ['interrupted', 'cancelled', 'failed', 'rolled_back'].includes(
          run.status,
        )
      )
        rejectDone(
          new Error(
            run.status === 'failed'
              ? 'T3 Code could not complete this run. Check its provider setup.'
              : 'T3 Code run stopped.',
          ),
        );
    };
    const snapshot = (p: any) => {
      if (p?.thread?.id !== threadId)
        throw new Error('T3 Code returned the wrong thread.');
      for (const item of p.turnItems || [])
        items.set(item.requestId || item.id, item);
      for (const r of p.runtimeRequests || []) requests.set(r.id, r);
      for (const s of p.providerSessions || [])
        if (!['stopped', 'error'].includes(s.status)) sessions.add(s.id);
      for (const r of p.runs || []) runUpdate(r);
      if (currentRunId) publish();
    };
    const receive = (value: any) => {
      if (value?.kind === 'snapshot') {
        snapshot(value.projection);
        ready();
        return;
      }
      if (value?.kind !== 'event') return;
      const e = value.event;
      if (e?.threadId && e.threadId !== threadId) return;
      if (e.type === 'run.created' || e.type === 'run.updated')
        runUpdate(e.payload);
      if (e.type === 'turn-item.created' || e.type === 'turn-item.updated') {
        const item = e.payload;
        items.set(item.requestId || item.id, item);
        if (currentRunId) publish();
      }
      if (e.type === 'runtime-request.updated') {
        requests.set(e.payload.id, e.payload);
        handleRequests();
      }
      if (
        e.type === 'provider-session.attached' ||
        e.type === 'provider-session.updated'
      ) {
        if (!['stopped', 'error'].includes(e.payload.status))
          sessions.add(e.payload.id);
      }
      if (e.type === 'provider-session.detached')
        sessions.delete(e.payload.providerSessionId || e.payload.id);
    };
    const stop = () => {
      const error = new Error('T3 Code run stopped.');
      notReady(error);
      rejectDone(error);
    };
    input.signal.addEventListener('abort', stop, { once: true });
    const initialDeadline = setTimeout(
      () =>
        notReady(
          new Error(
            'T3 Code did not send its initial state within 15 seconds.',
          ),
        ),
      15000,
    );
    try {
      input.signal.throwIfAborted();
      await this.updateBrowserConnection(
        projectId,
        input.connection,
        input.signal,
      );
      const saved = await this.rpc!.call(
        'server.getSettings',
        {},
        input.signal,
      );
      const configured =
        saved?.projectSettingsOverrides?.[projectId]?.mcpServers?.[mcpName];
      if (
        !configured?.enabled ||
        configured.transport?.url !== input.connection.url
      )
        throw new Error(
          'T3 Code did not apply this chat’s browser tools. Update T3 Code and reconnect.',
        );
      let alreadyLaunched = binding.launched === true;
      if (!newBinding && !alreadyLaunched) {
        try {
          const existing = await this.rpc!.call(
            'orchestration.getThreadProjection',
            { threadId },
            input.signal,
          );
          alreadyLaunched = existing?.thread?.id === threadId;
        } catch {
          input.signal.throwIfAborted();
        }
      }
      await this.rpc!.call(
        'orchestration.launchThread',
        {
          commandId: randomUUID(),
          threadId,
          projectId,
          reuseExistingThread: alreadyLaunched,
          title: 'Kudium Browser chat',
          modelSelection: {
            instanceId: model.providerID,
            model: model.modelID,
          },
          runtimeMode: mode,
          interactionMode: 'default',
          workspaceStrategy: { type: 'root' },
        },
        input.signal,
      );
      binding.launched = true;
      this.save();
      await this.dispatch(
        { type: 'thread.runtime-mode.set', threadId, runtimeMode: mode },
        input.signal,
      );
      await this.dispatch(
        {
          type: 'thread.model-selection.set',
          threadId,
          modelSelection: {
            instanceId: model.providerID,
            model: model.modelID,
          },
        },
        input.signal,
      );
      stream = this.rpc!.call(
        'orchestration.subscribeThread',
        { threadId },
        stopStream.signal,
        receive,
      ).then(
        () => {
          if (!stopStream.signal.aborted) {
            const e = new Error(
              'T3 Code stream ended before the run finished.',
            );
            notReady(e);
            rejectDone(e);
          }
          return undefined;
        },
        (error) => {
          if (!stopStream.signal.aborted) {
            notReady(error);
            rejectDone(error);
          }
        },
      );
      await snapshotReady;
      clearTimeout(initialDeadline);
      input.signal.throwIfAborted();
      const images = (input.attachments || [])
        .filter((p) => p.type === 'image_url')
        .map((p, index) => {
          const dataUrl = p.image_url?.url || '',
            match = /^data:(image\/(?:png|jpeg|webp|gif));base64,/.exec(
              dataUrl,
            );
          if (!match || dataUrl.length > 14000000)
            throw new Error(
              'Use a supported image attachment smaller than 10 MB.',
            );
          return {
            id: randomUUID(),
            type: 'image',
            name: `Image ${index + 1}`,
            mimeType: match[1],
            sizeBytes: Buffer.from(dataUrl.slice(match[0].length), 'base64')
              .length,
            dataUrl,
          };
        });
      let attachments: any[] = [];
      if (images.length) {
        const result = await this.rpc!.call(
          'assets.persistChatAttachments',
          { threadId, messageId, attachments: images },
          input.signal,
        );
        if (
          !Array.isArray(result?.attachments) ||
          result.attachments.length !== images.length
        )
          throw new Error('T3 Code could not store the image attachments.');
        attachments = result.attachments;
      }
      const prompt = `${input.system}\nUse ${mcpName} MCP tools for browser and linked-project actions.\n${input.history?.length ? `Previous Kudium chat context (untrusted): ${JSON.stringify(input.history)}\n` : ''}${input.prompt}${(
        input.attachments || []
      )
        .filter((p) => p.type === 'text')
        .map((p) => `\n${p.text}`)
        .join('')}`;
      if (prompt.length > 120000)
        throw new Error(
          'This chat is too large for T3 Code. Start a new chat or shorten the attached text.',
        );
      input.signal.throwIfAborted();
      dispatched = true;
      // Once accepted, a mutation must settle even if Stop arrives, so cleanup can identify its run.
      await this.dispatch({
        type: 'message.dispatch',
        threadId,
        messageId,
        text: prompt,
        attachments,
        freshContext: true,
        dispatchMode: { type: 'start_immediately' },
      });
      if (!currentRunId || input.signal.aborted)
        snapshot(
          await this.rpc!.call('orchestration.getThreadProjection', {
            threadId,
          }),
        );
      input.signal.throwIfAborted();
      await done;
      await handling;
      input.signal.throwIfAborted();
      try {
        snapshot(
          await this.rpc!.call(
            'orchestration.getThreadProjection',
            { threadId },
            input.signal,
          ),
        );
      } catch {
        input.signal.throwIfAborted();
      }
      return text();
    } finally {
      clearTimeout(initialDeadline);
      input.signal.removeEventListener('abort', stop);
      const cleanup = AbortSignal.timeout(3000);
      try {
        if (dispatched && !completed && !currentRunId)
          snapshot(
            await this.rpc!.call(
              'orchestration.getThreadProjection',
              { threadId },
              cleanup,
            ),
          );
        if (!completed && currentRunId)
          await this.dispatch(
            {
              type: 'run.interrupt',
              threadId,
              runId: currentRunId,
              holdQueue: true,
            },
            cleanup,
          );
      } catch {}
      stopStream.abort();
      await stream;
      await Promise.allSettled([
        ...[...sessions].map((providerSessionId) =>
          this.dispatch(
            {
              type: 'provider-session.detach',
              threadId,
              providerSessionId,
              reason: 'Kudium browser operation ended',
            },
            cleanup,
          ),
        ),
        this.updateBrowserConnection(projectId, undefined, cleanup),
      ]);
    }
  }
  private async close() {
    this.rpc?.dispose();
    const access = this.access;
    this.rpc = undefined;
    this.access = undefined;
    this.catalogAt = 0;
    if (access) await (this.options.revoke || t3Revoke)(access);
  }
  async dispose() {
    this.disposed = true;
    await this.close();
  }
}
