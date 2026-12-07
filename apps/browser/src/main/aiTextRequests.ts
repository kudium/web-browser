import type { WebContents } from 'electron';
import { isLocalAIEndpoint } from '../browser/aiProviders';
import {
  providerHeaders,
  providerMessage,
  providerRequest,
} from './aiTransport';
import { requestAIProvider } from './aiProviderRequest';

export interface AITextConfiguration {
  endpoint: string;
  model: string;
  key: string;
  contextWindow?: import('../browser/aiContextWindow').AIContextWindow;
}
export interface AITextRequest {
  system: string;
  input: string;
  signal: AbortSignal;
}
const hosts = new Map<
  number,
  {
    current: () => AITextConfiguration;
    pending: Set<AbortController>;
  }
>();

/** Main-process features share the selected provider, without chat history or tools. */
export function registerAITextRequests(
  host: WebContents,
  current: () => AITextConfiguration,
) {
  const owned = { current, pending: new Set<AbortController>() };
  hosts.set(host.id, owned);
  return () => {
    owned.pending.forEach((controller) => controller.abort());
    if (hosts.get(host.id) === owned) hosts.delete(host.id);
  };
}

export async function requestAIText(
  host: WebContents,
  request: AITextRequest,
): Promise<string> {
  const owner = hosts.get(host.id);
  if (!owner || host.isDestroyed())
    throw new Error('AI is unavailable in this window.');
  if (owner.pending.size >= 2)
    throw new Error('Two AI requests are already running. Try again shortly.');
  const configuration = { ...owner.current() };
  if (
    !configuration.model ||
    (!configuration.key && !isLocalAIEndpoint(configuration.endpoint))
  )
    throw new Error(
      'Configure an AI provider in Preferences → Assistant first.',
    );
  if (
    Buffer.byteLength(request.input) > 192 * 1024 ||
    request.system.length > 16000
  )
    throw new Error('The AI request is too large.');
  const controller = new AbortController();
  const abort = () => controller.abort(request.signal.reason);
  request.signal.addEventListener('abort', abort, { once: true });
  if (request.signal.aborted) abort();
  owner.pending.add(controller);
  const check = () => {
    controller.signal.throwIfAborted();
    const latest = owner.current();
    if (
      host.isDestroyed() ||
      hosts.get(host.id) !== owner ||
      latest.endpoint !== configuration.endpoint ||
      latest.model !== configuration.model ||
      latest.contextWindow !== configuration.contextWindow ||
      latest.key !== configuration.key
    )
      throw new Error(
        'The AI configuration changed. Generate again with the current provider.',
      );
  };
  try {
    check();
    const body = providerRequest(
      configuration.endpoint,
      configuration.model,
      [
        { role: 'system', content: request.system },
        { role: 'user', content: request.input },
      ],
      [],
      { contextManagement: false, contextWindow: configuration.contextWindow },
    );
    // Empty tool lists are rejected by some compatible providers. No tools are exposed.
    delete body.tools;
    const payload = await requestAIProvider(
      configuration.endpoint,
      {
        method: 'POST',
        headers: providerHeaders(configuration.endpoint, configuration.key),
        body: JSON.stringify(body),
      },
      controller.signal,
      () => {},
      60000,
      { maxResponseBytes: 128 * 1024 },
    );
    check();
    const message = providerMessage(configuration.endpoint, payload);
    if (
      message?.tool_calls?.length ||
      typeof message?.content !== 'string' ||
      !message.content.trim()
    )
      throw new Error('AI returned no usable text. No actions were executed.');
    if (Buffer.byteLength(message.content) > 10000)
      throw new Error('The generated message is too long.');
    return message.content.trim();
  } finally {
    request.signal.removeEventListener('abort', abort);
    owner.pending.delete(controller);
  }
}
