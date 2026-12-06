/** Local documents use normal sandboxed website views, never the trusted app UI. */
export function isLocalFileURL(value: string): boolean {
  try {
    const url = new URL(value);
    return /^file:\/\//i.test(value) && url.protocol === 'file:' &&
      !url.hostname && !url.username && !url.password && url.pathname.startsWith('/');
  } catch {
    return false;
  }
}

/** A remote document cannot acquire local-file access through navigation or popups. */
export function localDocumentNavigation(source: string, destination: string): boolean {
  return isLocalFileURL(source) && isLocalFileURL(destination);
}

export const browserDocumentExtensions = ['html', 'htm', 'pdf', 'txt', 'csv', 'json', 'xml', 'svg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'mp4', 'webm', 'mp3', 'wav', 'ogg'];
export function browserDocumentPath(value: string): boolean {
  return browserDocumentExtensions.includes(value.split('.').pop()?.toLowerCase() || '');
}

/** Absolute paths only. Encode path delimiters so # and ? remain filename characters. */
export function localPathURL(value: string): string | undefined {
  if (value.includes('\0') || value.length > 32768) return undefined;
  const windows = /^[a-z]:[\\/]/i.test(value);
  if (!value.startsWith('/') && !windows) return undefined;
  if (value.startsWith('//')) return undefined;
  const pathname = (windows ? '/' + value.replaceAll('\\', '/') : value)
    .split('/').map(segment => encodeURIComponent(segment)).join('/')
    .replace(/^\/([a-z])%3A\//i, '/$1:/');
  return new URL('file://' + pathname).href;
}

export function sameLocalDocument(first: string, second: string): boolean {
  if (!isLocalFileURL(first) || !isLocalFileURL(second)) return false;
  return new URL(first).pathname === new URL(second).pathname;
}

export function documentTitle(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'file:') return url.hostname;
  try { return decodeURIComponent(url.pathname.split('/').pop() || 'Local file'); }
  catch { return 'Local file'; }
}
