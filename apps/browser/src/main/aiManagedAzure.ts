import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { parse } from 'smol-toml';

// Recognize only the active user's Azure CLI Responses profile. No configuration
// command, environment variable, arbitrary endpoint or header is forwarded.
export function azureProfile(config: any) {
  const p = config.model_providers?.[config.model_provider];
  if (
    !p ||
    p.wire_api !== 'responses' ||
    typeof p.base_url !== 'string' ||
    !/^https:\/\/[a-z0-9-]+\.(cognitiveservices|openai)\.azure\.com\/openai\/v1\/?$/.test(
      p.base_url,
    )
  )
    return;
  const auth = p.auth;
  if (
    !['az', '/opt/homebrew/bin/az', '/usr/local/bin/az'].includes(
      auth?.command,
    ) ||
    !Array.isArray(auth.args)
  )
    return;
  const [
    group,
    action,
    resourceFlag,
    resource,
    subFlag,
    subscription,
    query,
    field,
    output,
    format,
  ] = auth.args;
  if (
    auth.args.length !== 10 ||
    group !== 'account' ||
    action !== 'get-access-token' ||
    resourceFlag !== '--resource' ||
    resource !== 'https://cognitiveservices.azure.com/' ||
    subFlag !== '--subscription' ||
    typeof subscription !== 'string' ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(subscription) ||
    query !== '--query' ||
    field !== 'accessToken' ||
    output !== '--output' ||
    format !== 'tsv'
  )
    return;
  return { url: p.base_url.replace(/\/$/, '') + '/responses', subscription };
}

export async function managedAzure(
  home: string | undefined,
  model: string,
  signal: AbortSignal,
) {
  // GUI launches may not inherit CODEX_HOME. Accept only the same user's
  // private Codex profile directories, never a workspace-provided path.
  if (
    typeof home !== 'string' ||
    path.dirname(home) !== os.homedir() ||
    !/^\.codex(?:-[a-zA-Z0-9_-]+)?$/.test(path.basename(home))
  )
    return;
  const dir = await fs.lstat(home).catch(() => undefined);
  if (!dir?.isDirectory() || dir.uid !== process.getuid?.() || dir.mode & 0o022)
    return;
  const file = path.join(home, 'config.toml');
  const stat = await fs.lstat(file).catch(() => undefined);
  if (
    !stat?.isFile() ||
    stat.size > 1024 * 1024 ||
    stat.uid !== process.getuid?.() ||
    stat.mode & 0o022 ||
    (await fs.realpath(file)) !== file
  )
    return;
  let profile;
  try {
    profile = azureProfile(parse(await fs.readFile(file, 'utf8')));
  } catch {
    throw new Error('Unable to read the Codex provider configuration.');
  }
  if (!profile) return;
  const {
    AzureCliCredential,
  }: typeof import('@azure/identity') = require('@azure/identity');
  const credential = new AzureCliCredential({
    subscription: profile.subscription,
    processTimeoutInMs: 10000,
  });
  return serveAzureResponses(model, signal, async (body, abortSignal) => {
    const access = await credential.getToken(
      'https://cognitiveservices.azure.com/.default',
      { abortSignal },
    );
    return fetch(profile.url, {
      method: 'POST',
      body,
      redirect: 'error',
      signal: abortSignal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + access.token,
      },
    });
  });
}

// One turn, one deployment, no general-purpose HTTP forwarding. Azure credentials
// remain in the main process. Codex receives only the response stream.
export async function serveAzureResponses(
  model: string,
  signal: AbortSignal,
  send: (body: string, signal: AbortSignal) => Promise<Response>,
) {
  signal.throwIfAborted();
  const route = '/' + randomUUID();
  const server = createServer(async (req, res) => {
    const stop = new AbortController();
    res.once('close', () => stop.abort());
    try {
      if (
        req.method !== 'POST' ||
        req.url !== route + '/responses' ||
        req.headers['content-encoding']
      ) {
        res.writeHead(404).end();
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 16 * 1024 * 1024) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString('utf8');
      const payload = JSON.parse(body);
      if (payload.model !== model || payload.stream !== true) {
        res.writeHead(400).end();
        return;
      }
      const result = await send(
        JSON.stringify(payload),
        AbortSignal.any([signal, stop.signal, AbortSignal.timeout(180000)]),
      );
      if (!result.ok || !result.body) {
        await result.body?.cancel();
        res.writeHead(result.status).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      await pipeline(result.body, res);
    } catch {
      if (res.headersSent) res.destroy();
      else res.writeHead(502).end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const dispose = () => {
    signal.removeEventListener('abort', dispose);
    server.close();
    server.closeAllConnections();
  };
  if (!address || typeof address === 'string' || signal.aborted) {
    dispose();
    signal.throwIfAborted();
    throw new Error('Azure connection unavailable.');
  }
  signal.addEventListener('abort', dispose, { once: true });
  return { url: 'http://127.0.0.1:' + address.port + route, dispose };
}
