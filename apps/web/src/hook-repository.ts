import { createHash } from 'node:crypto';
import { z } from 'zod';
import { parseHookPackage, type HookPackage } from '../../../packages/hooks/package';
import { hookSourceValidator } from './hook-validation';

export const hookRepository = 'kudium/web-browser-hooks';
const path = z.string().regex(/^hooks\/[a-z0-9]+(?:-[a-z0-9]+)*\/package\.json$/);
const entry = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
  marketplaceId: z.string().min(1).max(100).optional(),
  publisher: z.string().regex(/^[a-z][a-z0-9_]{2,29}$/),
  version: z.number().int().positive(),
  path,
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export const hookCatalog = z.object({schemaVersion: z.literal(1), hooks: z.array(entry).max(100)}).strict();
export type RepositoryHook = z.infer<typeof entry> & { package: HookPackage };
export function parseHookCatalog(value: unknown) {
  const catalog = hookCatalog.parse(value);
  for (const key of ['slug', 'marketplaceId', 'path'] as const) {
    const values = catalog.hooks.map(item => item[key]).filter(Boolean);
    if (new Set(values).size !== values.length) throw new Error(`Duplicate catalog ${key}.`);
  }
  for (const item of catalog.hooks)
    if (item.path !== `hooks/${item.slug}/package.json`) throw new Error('Package path must match hook slug.');
  return catalog;
}
export function repositoryChange(version: number, hash: string, incoming: RepositoryHook) {
  const nextHash = createHash('sha256').update(JSON.stringify(incoming.package)).digest('hex');
  if (incoming.version === version && nextHash === hash) return 'unchanged';
  if (incoming.version !== version + 1)
    throw new Error(`Version conflict for ${incoming.slug}: marketplace is v${version}; use v${version + 1} for an update, or v${version} with identical content.`);
  return 'updated';
}
/** Every read is pinned to one immutable commit. No redirects, credentials or arbitrary hosts. */
export async function fetchHookCatalog(commit: string, fetcher: (url: string, init?: RequestInit) => Promise<Response> = fetch) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('Supply a full 40-character Git commit SHA.');
  const signal = AbortSignal.timeout(60000);
  let total = 0;
  const read = async (file: string) => {
    const response = await fetcher(`https://raw.githubusercontent.com/${hookRepository}/${commit}/${file}`, {signal, redirect:'error'});
    if (!response.ok) throw new Error(`Repository file ${file} returned HTTP ${response.status}.`);
    const reader = response.body?.getReader();
    if (!reader) throw new Error(`Empty repository file: ${file}.`);
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const {value, done} = await reader.read();
        if (done) break;
        size += value.byteLength;
        total += value.byteLength;
        if (size > 256 * 1024 || total > 8 * 1024 * 1024) throw new Error('Repository exceeds the 256 KiB file or 8 MiB catalog limit.');
        chunks.push(value);
      }
    } finally { await reader.cancel(); }
    return Buffer.concat(chunks);
  };
  const catalog = parseHookCatalog(JSON.parse((await read('catalog.json')).toString('utf8')));
  const hooks: RepositoryHook[] = [];
  for (const item of catalog.hooks) {
    const bytes = await read(item.path);
    if (createHash('sha256').update(bytes).digest('hex') !== item.sha256) throw new Error(`Checksum mismatch for ${item.slug}.`);
    const pkg = parseHookPackage(JSON.parse(bytes.toString('utf8')));
    hookSourceValidator.assert({...pkg.lifecycle, actions:pkg.actions});
    hooks.push({...item, package:pkg});
  }
  return {commit, hooks};
}
