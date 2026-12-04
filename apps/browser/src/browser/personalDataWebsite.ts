/** Transport support is separate from origin scope, consent and vault authentication. */
export function personalDataWebsiteOrigin(value: string): string {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error('Use an HTTP or HTTPS website without embedded credentials.');
  return url.origin;
}
export function isPersonalDataWebsite(value: string): boolean {
  try { personalDataWebsiteOrigin(value); return true; }
  catch { return false; }
}
