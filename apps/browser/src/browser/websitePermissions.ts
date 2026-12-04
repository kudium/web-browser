/** External app grants are scoped to a protocol, never every app a site can launch. */
export function externalAppProtocol(value: string) {
  try {
    const url = new URL(value);
    const protocol = url.protocol.slice(0, -1);
    if (!/^[a-z][a-z0-9+.-]{0,63}$/.test(protocol) || url.username || url.password ||
        ['http', 'https', 'file', 'javascript', 'data', 'blob', 'about', 'chrome', 'chrome-extension', 'devtools', 'vbscript'].includes(protocol)) return undefined;
    return protocol;
  } catch { return undefined; }
}

export function websitePermissionLabel(key: string) {
  if (/^ai-upload-folder:[a-f0-9]{64}$/.test(key)) return 'AI uploads from approved folder';
  const protocol = /^openExternal:([a-z][a-z0-9+.-]{0,63})$/.exec(key)?.[1];
  if (protocol) return `Open ${protocol} links`;
  if (key === 'openExternal') return 'Opening other apps';
  return key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/-/g, ' ');
}
