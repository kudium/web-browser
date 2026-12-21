import { managedAzure } from './aiManagedAzure';
import fs from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { T3Rpc, t3LocalAccess, t3Revoke, type T3Access } from './aiT3Transport';
import {
  openCodeModel,
  bindAIEngineProject,
  type AIEngineProject,
} from '../browser/aiEngines';
import { nativeProviderAvailable } from './aiNativeSandbox';
import { t3ProjectMcp } from './aiT3ProjectMcp';

export type T3Provider = {
  id: string;
  driver: string;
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
        !String(p.instanceId).startsWith('kudium-chat-') &&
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
      driver: p.driver,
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
  workspaceRoot?: string;
  project?: AIEngineProject;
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
// Coordinate guards across browser windows connected to the same T3 environment.
const sharedProjectGuards = new Map<
  string,
  { count: number; before: Record<string, unknown> }
>();
const sharedProjectLocks = new Map<string, Promise<void>>();
export class AIT3 {
  private access?: T3Access;
  private rpc?: T3Rpc;
  private connecting?: Promise<void>;
  private disposed = false;
  private environmentId = '';
  private providers: T3Provider[] = [];
  private catalogAt = 0;
  private providerConfigs = new Map<string, any>();
  private projectGuards = sharedProjectGuards;
  private projectLocks = sharedProjectLocks;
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
        this.readCatalog(config);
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
  private readCatalog(config: any) {
    this.providers = t3Providers(config).filter((provider) =>
      ['codex', 'claudeAgent', 'opencode'].includes(provider.driver),
    );
    this.providerConfigs.clear();
    for (const provider of this.providers)
      this.providerConfigs.set(
        provider.id,
        config.settings?.providerInstances?.[provider.id] || {
          driver: provider.driver,
          config: {},
        },
      );
  }
  private async projectLock<T>(
    id: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const previous = this.projectLocks.get(id) || Promise.resolve();
    const result = previous.then(operation);
    const tail = result.then(
      () => {},
      () => {},
    );
    this.projectLocks.set(id, tail);
    try {
      return await result;
    } finally {
      if (this.projectLocks.get(id) === tail) this.projectLocks.delete(id);
    }
  }
  private async guardProject(projectId: string, signal: AbortSignal) {
    const key = this.environmentId + '\0' + projectId;
    await this.projectLock(key, async () => {
      const existing = this.projectGuards.get(key);
      if (existing) {
        existing.count++;
        return;
      }
      const settings = await this.rpc!.call('server.getSettings', {}, signal);
      const before = settings.projectSettingsOverrides?.[projectId] || {};
      await this.rpc!.call(
        'server.updateSettings',
        {
          patch: {
            projectSettingsOverrides: {
              [projectId]: {
                ...before,
                enableAgentBrowserAccess: false,
                enableAgentDeviceAccess: false,
              },
            },
          },
        },
        signal,
      );
      this.projectGuards.set(key, { count: 1, before });
    });
    return (cleanup: AbortSignal) =>
      this.projectLock(key, async () => {
        const owned = this.projectGuards.get(key);
        if (!owned || --owned.count) return;
        try {
          const settings = await this.rpc!.call(
            'server.getSettings',
            {},
            cleanup,
          );
          const current = { ...settings.projectSettingsOverrides?.[projectId] };
          for (const key of [
            'enableAgentBrowserAccess',
            'enableAgentDeviceAccess',
          ]) {
            if (current[key] !== false) continue;
            if (Object.hasOwn(owned.before, key))
              current[key] = owned.before[key];
            else delete current[key];
          }
          await this.rpc!.call(
            'server.updateSettings',
            { patch: { projectSettingsOverrides: { [projectId]: current } } },
            cleanup,
          );
        } finally {
          this.projectGuards.delete(key);
        }
      });
  }
  cachedProviders() {
    return this.providers.map((p) => ({
      ...p,
      models: [...p.models],
      modes: [...p.modes],
    }));
  }
  private executable(provider: T3Provider) {
    return this.providerConfigs.get(provider.id)?.config?.binaryPath ||
      (provider.driver === 'claudeAgent' ? 'claude' : provider.driver);
  }
  async models(managed = false) {
    await this.ensure();
    if (Date.now() - this.catalogAt > 30000) {
      this.readCatalog(await this.rpc!.call('server.getConfig', {}));
      this.catalogAt = Date.now();
    }
    return this.providers
      .filter(p => !managed || (p.modes.includes('approval-required') &&
        !(this.providerConfigs.get(p.id)?.environment || []).some((v:any) => v.valueRedacted && !v.secret) &&
        nativeProviderAvailable(this.executable(p))))
      .flatMap((p) => p.models.map((model) => `${p.id}/${model}`))
      .slice(0, 2000);
  }
  private dispatch(command: any, signal?: AbortSignal) {
    return this.rpc!.call(
      'orchestration.dispatchCommand',
      { commandId: randomUUID(), ...command },
      signal,
    );
  }
  async run(input: {
    project: AIEngineProject;
    checkProject?: () => void;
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
    input.checkProject?.();
    if (!input.project)
      throw new Error('Link a project folder to use T3 Code.');
    let binding: Binding | undefined = this.bindings[input.chatId];
    if (binding && binding.environmentId !== this.environmentId)
      throw new Error(
        'This chat belongs to another T3 Code environment. Start a new Kudium chat.',
      );
    if (binding?.project) bindAIEngineProject(binding.project, input.project);
    // Migrate older scratch bindings automatically, without modifying or deleting their threads.
    if (binding && !binding.project) binding = undefined;
    const newBinding = !binding;
    if (!binding) {
      const projects = await this.rpc!.projects(input.signal);
      input.checkProject?.();
      let registered = projects.find((p) => {
        try {
          return fs.realpathSync(p.workspaceRoot) === input.project.root;
        } catch {
          return false;
        }
      });
      if (!registered) {
        const projectId = randomUUID();
        try {
          await this.rpc!.call(
            'projects.mutate',
            {
              type: 'project.create',
              commandId: randomUUID(),
              projectId,
              title: input.project.name,
              workspaceRoot: input.project.root,
            },
            input.signal,
          );
          registered = { id: projectId, workspaceRoot: input.project.root };
        } catch (error) {
          input.signal.throwIfAborted();
          registered = (await this.rpc!.projects(input.signal)).find((p) => {
            try {
              return fs.realpathSync(p.workspaceRoot) === input.project.root;
            } catch {
              return false;
            }
          });
          if (!registered) throw error;
        }
      }
      binding = {
        threadId: randomUUID(),
        projectId: registered.id,
        environmentId: this.environmentId,
        workspaceRoot: input.project.root,
        project: input.project,
      };
      this.bindings[input.chatId] = binding;
      this.save();
    }
    const { threadId, projectId } = binding,
      mcpName = 'kudium-chat',
      messageId = randomUUID();
    const stopStream = new AbortController();
    let currentRunId: string | undefined,
      completed = false,
      dispatched = false,
      stream: Promise<unknown> | undefined;
    let releaseAzure: (() => void) | undefined;
    let releaseProjectMcp: (() => void) | undefined;
    let releaseProjectGuard:
      ((signal: AbortSignal) => Promise<void>) | undefined;
    let privateProviderId: string | undefined;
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
    let firstResponse: NodeJS.Timeout | undefined;
    const checkItem = (item: any) => {
      if (!currentRunId || item.runId !== currentRunId || completed) return;
      if (item.type === 'system_notice' &&
          (item.title === 'MCP server kudium-chat failed to start' ||
           item.nativeItemRef?.nativeId?.startsWith('mcp-startup-failed:') &&
           item.nativeItemRef.nativeId.endsWith(':kudium-chat'))) {
        rejectDone(new Error('T3 Code could not connect to Kudium browser tools. Check local browser control and retry.'));
      }
      if (item.type === 'error' && item.failure?.class === 'transport_error') {
        if (item.failure.retryable === false || item.retry?.attempt >= 3)
          rejectDone(new Error('T3 Code could not reach the model provider. Check the connection and provider sign-in, then retry.'));
        else input.onStatus('T3 Code is reconnecting to the model provider…');
      }
      if (['assistant_message','user_input_request','approval_request','tool_call','reasoning'].includes(item.type))
        clearTimeout(firstResponse);
    };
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
        clearTimeout(firstResponse);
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
      if (!currentRunId) {
        currentRunId = run.id;
        for (const item of items.values()) checkItem(item);
      }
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
      for (const item of p.turnItems || []) {
        items.set(item.requestId || item.id, item);
        checkItem(item);
      }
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
        checkItem(item);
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
      input.checkProject?.();
      releaseProjectGuard = await this.guardProject(projectId, input.signal);
      const original = this.providerConfigs.get(provider.id);
      if (
        (original.environment || []).some(
          (v: any) => v.valueRedacted && !v.secret,
        )
      )
        throw new Error(
          'This T3 provider uses a private environment value that cannot be inherited. Use its signed-in provider home instead.',
        );
      const isolated = !!input.project.managed && mode !== 'full-access';
      const azure = isolated && provider.driver === 'codex'
        ? await managedAzure(original.config?.homePath, model.modelID, input.signal)
        : undefined;
      releaseAzure = azure?.dispose;
      input.checkProject?.();
      const launcher = t3ProjectMcp(
        input.project.root,
        provider.driver,
        input.connection,
        this.executable(provider),
        isolated,
        azure?.url,
      );
      releaseProjectMcp = launcher.dispose;
      privateProviderId =
        'kudium-chat-' +
        createHash('sha256')
          .update(input.chatId + '\0' + provider.id)
          .digest('hex')
          .slice(0, 16) +
        '-' +
        messageId.slice(0, 8);
      await this.rpc!.call(
        'server.updateSettings',
        {
          patch: {},
          providerInstanceMutation: {
            operation: 'upsert',
            instanceId: privateProviderId,
            instance: {
              ...original,
              ...(isolated && {environment:[]}),
              enabled: true,
              displayName: 'Kudium ' + input.project.name,
              config: { ...original.config, binaryPath: launcher.binary },
            },
          },
        },
        input.signal,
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
      if (!alreadyLaunched)
        await this.rpc!.call(
          'orchestration.launchThread',
          {
            commandId: randomUUID(),
            creationSource: 'mcp',
            threadId,
            projectId,
            reuseExistingThread: false,
            title: 'Kudium Browser chat',
            modelSelection: {
              instanceId: privateProviderId,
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
            instanceId: privateProviderId,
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
      const prompt = `${input.system}\nUse only the ${mcpName} MCP server for Kudium browser actions. Other browser connections refer to different sessions.\n${input.history?.length ? `Previous Kudium chat context (untrusted): ${JSON.stringify(input.history)}\n` : ''}${input.prompt}${(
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
      firstResponse = setTimeout(() => rejectDone(new Error(
        'T3 Code did not start responding within 90 seconds. Check the provider in T3 Code and retry.',
      )), 90000);
      // Once accepted, a mutation must settle even if Stop arrives, so cleanup can identify its run.
      await this.dispatch({
        type: 'message.dispatch',
        createdBy: 'user',
        creationSource: 'mcp',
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
      clearTimeout(firstResponse);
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
      ]);
      if (privateProviderId)
        await this.rpc!.call(
          'server.updateSettings',
          {
            patch: {},
            providerInstanceMutation: {
              operation: 'remove',
              instanceId: privateProviderId,
            },
          },
          cleanup,
        ).catch(() => {});
      await releaseProjectGuard?.(cleanup).catch(() => {});
      releaseAzure?.();
      releaseProjectMcp?.();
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
