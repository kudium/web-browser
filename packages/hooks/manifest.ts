import {parseHookPackage, type HookPackage} from './package';

export interface HookAuthor { name: string; username?: string; url?: string }
export interface HookManifest {
  manifestVersion: 1;
  version: number;
  marketplaceId?: string;
  author: HookAuthor;
  screenshots?: string[];
  hook: HookPackage;
}
export function parseHookAuthor(value: unknown): HookAuthor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid hook author.');
  const author = value as HookAuthor;
  if (Object.keys(author).some(key => !['name','username','url'].includes(key)) ||
      typeof author.name !== 'string' || !author.name.trim() || author.name.length > 120 ||
      (author.username !== undefined && (typeof author.username !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(author.username))))
    throw new Error('Invalid hook author.');
  if (author.url !== undefined) {
    if (typeof author.url !== 'string' || author.url.length > 4096) throw new Error('Invalid author website.');
    const url = new URL(author.url);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Use an HTTPS author website without credentials.');
  }
  return {...author,name:author.name.trim()};
}
export function parseHookManifest(value: unknown): HookManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a hook manifest.');
  const data = value as HookManifest;
  if (Object.keys(data).some(key => !['manifestVersion','version','marketplaceId','author','screenshots','hook'].includes(key)) ||
      data.manifestVersion !== 1 || !Number.isSafeInteger(data.version) || data.version < 1 ||
      (data.marketplaceId !== undefined && (typeof data.marketplaceId !== 'string' || !data.marketplaceId || data.marketplaceId.length > 100)) ||
      (data.screenshots !== undefined && (!Array.isArray(data.screenshots) || data.screenshots.length > 3 ||
        data.screenshots.some(file => typeof file !== 'string' || !/^screenshots\/[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/.test(file)))))
    throw new Error('Invalid hook manifest metadata.');
  return {...data,author:parseHookAuthor(data.author),hook:parseHookPackage(data.hook)};
}
