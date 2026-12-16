// File names people search for that look like domains but have no such TLD.
const fileEndings = new Set([
  'js', 'jsx', 'mjs', 'cjs', 'tsx', 'json', 'html', 'htm', 'css', 'scss', 'txt',
  'pdf', 'php', 'exe', 'dmg', 'yml', 'yaml', 'xml', 'csv', 'doc', 'docx', 'xls',
  'xlsx', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'mp3', 'mp4', 'log', 'sql', 'env',
]);

/** Decide whether typed text is a website address rather than a search. */
export function isNavigationAddress(query: string): boolean {
  const input = query.trim();
  if (/^https?:\/\//i.test(input)) return true;
  // Spaces may appear in a path, never in the website name before it.
  const authority = input.split(/[/?#]/, 1)[0];
  const [, host, port] = /^([^\s:@]+)(:\d{1,5})?$/.exec(authority) || [];
  if (!host) return false;
  if (/^localhost$/i.test(host)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host))
    return host.split('.').every((part) => Number(part) <= 255);
  const labels = host.replace(/\.$/, '').split('.');
  const ending = labels[labels.length - 1].toLowerCase();
  return (
    labels.length > 1 &&
    labels.every((part) => /^[\p{L}\p{N}_-]+$/u.test(part)) &&
    /^(\p{L}{2,}|xn--[a-z\d-]+)$/u.test(ending) &&
    (!fileEndings.has(ending) || !!port || input.length > authority.length)
  );
}

/** Local development servers rarely have certificates. */
export const isLocalServer = (address: string) =>
  /^(localhost|127(\.\d{1,3}){3})(:\d+)?([/?#]|$)/i.test(address.trim());
