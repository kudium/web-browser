/** Normalize public package links without granting execution permission. */
export function hookSourceURL(url: URL): URL {
  if (url.hostname === 'github.com') {
    if (/^\/[^/]+\/[^/]+\/(?:releases\/download\/[^/]+|raw\/[^/]+)\/.+\.json$/.test(url.pathname)) return url;
    const match = /^\/([^/]+)\/([^/]+)\/blob\/(.+)$/.exec(url.pathname);
    if (!match || !match[3].endsWith('.json'))
      throw new Error('Choose a GitHub hook JSON file, using its file link or Raw URL.');
    return new URL(`https://raw.githubusercontent.com/${match[1]}/${match[2]}/${match[3]}`);
  }
  if (url.origin === 'https://browser.kudium.com' && /^\/hooks\/[^/]+$/.test(url.pathname))
    return new URL(`/v1${url.pathname}/package`, url.origin);
  return url;
}
