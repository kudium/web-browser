import { shell, systemPreferences, type BrowserWindow } from 'electron';
import { showBrowserDialog } from './dialogs';

type Device = 'camera' | 'microphone';
const asking = new Map<Device, Promise<boolean>>();

export function mediaAvailable(keys: string[]) {
  return (
    process.platform !== 'darwin' ||
    keys.every(
      (key) =>
        systemPreferences.getMediaAccessStatus(key as Device) === 'granted',
    )
  );
}

/** A website grant cannot grant access to the Mac's devices. Ask only for
 * the requested devices, after the site decision, with no fallback capture. */
export async function requestWebsiteMedia(
  owner: BrowserWindow,
  keys: string[],
  signal: AbortSignal,
) {
  if (process.platform !== 'darwin') return true;
  for (const device of keys as Device[]) {
    if (signal.aborted || owner.isDestroyed()) return false;
    const status = systemPreferences.getMediaAccessStatus(device);
    if (status === 'granted') continue;
    if (status === 'not-determined') {
      let request = asking.get(device);
      if (!request) {
        request = systemPreferences
          .askForMediaAccess(device)
          .finally(() => asking.delete(device));
        asking.set(device, request);
      }
      if (!(await request)) return false;
      continue;
    }
    if (status === 'denied') {
      const pane = device === 'camera' ? 'Camera' : 'Microphone';
      const answer = await showBrowserDialog(owner, {
        type: 'question',
        title: 'Website permissions',
        signal,
        message: `${pane} access is off`,
        detail: 'Allow Kudium Browser in System Settings, then reload this page.',
        buttons: ['Cancel', 'Open System Settings'],
        cancelId: 0,
        defaultId: 0,
      });
      if (answer.response === 1 && !signal.aborted && !owner.isDestroyed())
        await shell.openExternal(
          'x-apple.systempreferences:com.apple.preference.security?Privacy_' +
            pane,
        );
    }
    return false;
  }
  return !signal.aborted;
}
