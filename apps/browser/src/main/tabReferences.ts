import { isDeviceLink } from '../browser/devices';
import type { BrowserWindow } from 'electron';
import type { IApp } from '../types';
import { parseTabReference, resolveTabReference } from '../browser/tabReferences';
const hosts = new Map<BrowserWindow, { tabs: () => IApp[]; owner: (id: string) => BrowserWindow }>();
/** Cached workspace identities, shared by navigation and browser-owned UI. */
export function getReferenceTabs(): IApp[] {
  const tabs = new Map<string, IApp>();
  for (const [host, access] of hosts) if (!host.isDestroyed())
    access.tabs().forEach(tab => { if (!tabs.has(tab.id)) tabs.set(tab.id, tab); });
  return [...tabs.values()];
}
export function registerTabReferences(host: BrowserWindow, tabs: () => IApp[], owner: (id: string) => BrowserWindow) {
  hosts.set(host, { tabs, owner });
  host.once('closed', () => hosts.delete(host));
}
/** Navigation only; the trusted renderer retains its normal group-unlock flow. */
export function openTabReference(value: string, fallback?: BrowserWindow): boolean {
  if (isDeviceLink(value) && fallback && !fallback.isDestroyed()) {
    fallback.webContents.send('device-reveal');
    return true;
  }
  if (!parseTabReference(value)) return false;
  for (const [host, access] of hosts) {
    if (host.isDestroyed()) continue;
    const tab = resolveTabReference(value, access.tabs());
    if (!tab) continue;
    const owner = access.owner(tab.id);
    if (owner.isDestroyed()) continue;
    if (owner.isMinimized()) owner.restore();
    owner.show(); owner.focus();
    owner.webContents.send('browser-tab-request', { action: 'select', id: tab.id });
    return true;
  }
  if (fallback && !fallback.isDestroyed()) fallback.webContents.send('browser-tab-request', { action: 'open-reference', url: value });
  return true;
}
