import type { WebContents } from 'electron';
import { FaviconDecoder } from './faviconDecoder';
import { FaviconLoader, faviconCandidates } from './faviconLoader';
import { fetchPageFavicon } from './pageFavicon';
import { decodedSiteIcon, siteIconOrigin } from '../browser/siteIcons';

// Electron Session identity keeps normal, isolated and private profiles separate.
const siteIcons = new WeakMap<WebContents['session'], Map<string, string>>();

/** Shared bounded fetch, decode and page-context fallback for website icons. */
export class FaviconResolver {
  private loader = new FaviconLoader();

  private decoder = new FaviconDecoder();

  private requests = new Map<string, symbol>();

  cached(contents: WebContents, url: string): string {
    const origin = siteIconOrigin(url);
    return origin && !contents.isDestroyed() ? siteIcons.get(contents.session)?.get(origin) || '' : '';
  }

  private remember(contents: WebContents, url: string, icon: string) {
    const origin = siteIconOrigin(url);
    if (!origin || !decodedSiteIcon(icon)) return;
    let cache = siteIcons.get(contents.session);
    if (!cache) { cache = new Map(); siteIcons.set(contents.session, cache); }
    cache.delete(origin);
    cache.set(origin, icon);
    while (cache.size > 128) cache.delete(cache.keys().next().value!);
  }

  cancel(id: string) {
    this.requests.delete(id);
    this.loader.cancel(id);
  }

  clear() {
    this.requests.clear();
    this.loader.clear();
    this.decoder.clear();
  }

  async resolve(
    id: string,
    contents: WebContents,
    declared: string[],
    accept: (icon: string) => void
  ): Promise<void> {
    if (contents.isDestroyed()) return;
    this.cancel(id);
    const request = Symbol(id);
    this.requests.set(id, request);
    const pageURL = contents.getURL();
    const cached = this.cached(contents, pageURL);
    if (cached) accept(cached);
    const candidates = faviconCandidates(declared, pageURL);
    const current = () =>
      this.requests.get(id) === request &&
      !contents.isDestroyed() &&
      contents.getURL() === pageURL;
    const decode = async (bytes: Buffer, signal: AbortSignal) => {
      const icon = await this.decoder.decode(bytes, signal);
      signal.throwIfAborted();
      if (current()) { this.remember(contents, pageURL, icon); accept(icon); }
    };
    try {
      try {
        await this.loader.load(
          id,
          candidates,
          (address, options) => contents.session.fetch(address, options),
          decode
        );
      } catch (error) {
        if (!current()) throw error;
        // Retry even when a successful HTTP response contained a challenge
        // document or an image our decoder could not read.
        const pageCandidates = candidates.filter((address) => {
          const icon = new URL(address);
          return (
            ['http:', 'https:'].includes(icon.protocol) &&
            icon.origin === new URL(pageURL).origin
          );
        });
        if (!pageCandidates.length) throw error;
        await this.loader.load(
          id,
          pageCandidates,
          (address, options) =>
            fetchPageFavicon(contents, address, pageURL, options.signal),
          decode
        );
      }
    } finally {
      if (this.requests.get(id) === request) this.requests.delete(id);
    }
  }
}
