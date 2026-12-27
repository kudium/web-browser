import {
  openSetupTerminal,
  checkDeviceSetup,
  installDeviceHelper,
} from './deviceSetup';
import { app, dialog, shell, ipcMain, type BrowserWindow } from 'electron';
import fs from 'fs';
import path from 'path';
import {
  canPower,
  deviceDefaults,
  deviceHelperVersion,
  expoHubVersion,
  type DevicePreferences,
  type DeviceRequest,
} from '../browser/devices';
import { LocalDeviceBridge } from './deviceBridge';
import { DeviceManager } from './deviceManager';

const hosts = new Map<
  number,
  { host: BrowserWindow; view: 'main' | 'settings'; url: string }
>();
function trusted(id: number) {
  const entry = hosts.get(id);
  if (
    entry &&
    !entry.host.isDestroyed() &&
    !entry.host.webContents.isDestroyed() &&
    entry.host.webContents.getURL().split('#')[0] === entry.url
  )
    return entry;
  return undefined;
}
function preferences(input: unknown): DevicePreferences {
  const prefs = { ...deviceDefaults };
  for (const key of Object.keys(prefs) as (keyof DevicePreferences)[]) {
    const value: unknown = (input as DevicePreferences)?.[key];
    if ((key === 'transfer' || key === 'clipboard') && value === undefined) continue;
    if (key === 'enabled' && typeof value === 'boolean') {
      prefs.enabled = value;
    } else if (key !== 'enabled' && typeof value === 'boolean') {
      // Older versions stored Ask as true and Deny as false.
      prefs[key] = value ? 'ask' : 'deny';
    } else if (
      key !== 'enabled' &&
      (value === 'ask' || value === 'deny' || value === 'allow')
    ) {
      prefs[key] = value;
    } else throw Error('Invalid device preferences.');
  }
  return prefs;
}
let service: DeviceManager;
export function devices() {
  if (!service) throw Error('Open a regular browser window.');
  return service;
}
/** Navigation only. A reveal never moves a connection or approves a request. */
export function revealDevices(fallback?: BrowserWindow) {
  const id = service?.window;
  const owner = id === undefined ? undefined : trusted(id);
  const target = owner?.view === 'main' ? owner.host : fallback;
  if (!target || target.isDestroyed() || target.webContents.isDestroyed())
    return false;
  if (target.isMinimized()) target.restore();
  target.show();
  target.focus();
  target.webContents.send('device-reveal');
  return true;
}
export function registerDeviceWindow(
  host: BrowserWindow,
  view: 'main' | 'settings',
  url: string,
) {
  const id = host.webContents.id;
  hosts.set(id, { host, view, url: new URL(url).href });
  if (!service) {
    const file = path.join(app.getPath('userData'), 'device-permissions.json');
    let prefs = deviceDefaults;
    try {
      prefs = preferences(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch {
      /* Missing or invalid preferences leave access off. */
    }
    service = new DeviceManager(
      new LocalDeviceBridge(),
      prefs,
      () => {
        for (const [key] of hosts)
          trusted(key)?.host.webContents.send('devices-changed');
      },
      // macOS reports a covered window, or one on another Space, as hidden.
      // Only a closed window ends access. The panel suspends itself.
      (key) => trusted(key)?.view === 'main',
      async (key, phone) => {
        const entry = trusted(key);
        if (!entry || entry.view !== 'main') throw Error('Open Devices first.');
        const picked = await dialog.showOpenDialog(entry.host, {
          title: 'Send a file to ' + phone.name,
          message: phone.platform === 'android'
            ? 'Copy to Downloads on ' + phone.name
            : phone.kind === 'simulator'
              ? 'Copy photos and videos to Simulator Photos. Other files sync through iCloud Drive → Kudium Transfers.'
              : 'Copy to iCloud Drive → Kudium Transfers. This syncs to devices on your Apple Account.',
          properties: ['openFile'],
          buttonLabel: 'Send file',
        });
        return picked.canceled ? undefined : picked.filePaths[0];
      },
    );
    app.once('before-quit', (event) => {
      if (
        !service.state.connected &&
        !service.state.phones.length &&
        !service.state.pending
      )
        return;
      event.preventDefault();
      const deadline = setTimeout(() => app.quit(), 3000);
      void service.disconnect().finally(() => {
        clearTimeout(deadline);
        app.quit();
      });
    });
    ipcMain.handle('devices', async (event, r: DeviceRequest) => {
      const key = event.sender.id;
      const entry = trusted(key);
      if (
        !entry ||
        event.senderFrame !== event.sender.mainFrame ||
        entry.host.webContents !== event.sender
      )
        throw Error('Unavailable in this window.');
      if (entry.view === 'settings') {
        if (r.action === 'preferences') {
          const next = preferences(r.prefs);
          fs.writeFileSync(file + '.tmp', JSON.stringify(next), {
            mode: 0o600,
          });
          fs.renameSync(file + '.tmp', file);
          service.configure(next);
        } else if (r.action !== 'state') throw Error('Use the Devices panel.');
        return { prefs: service.state.prefs, phones: [] };
      }
      if (r.action === 'preferences') throw Error('Use Preferences.');
      // The working list may be open in another window or with the panel hidden.
      if (r.action === 'stop-ai') {
        service.stopAI();
        return service.read(key);
      }
      if (r.action === 'reveal') {
        revealDevices(entry.host);
        return service.read(key);
      }
      if (r.action === 'shutdown') {
        service.checkSetup(key);
        const phones = service
          .read(key)
          .phones.filter(
            (p) =>
              canPower(p, false) &&
              Array.isArray(r.ids) &&
              r.ids.includes(p.id),
          );
        if (!phones.length || phones.length !== r.ids.length)
          throw Error('Refresh the device list.');
        const { response } = await dialog.showMessageBox(entry.host, {
          type: 'question',
          message:
            phones.length === 1
              ? 'Stop ' + phones[0].name + '?'
              : 'Stop ' + phones.length + ' virtual devices?',
          detail:
            phones.map((p) => p.name).join(', ') +
            '. Running apps will close, including sessions in other tools.',
          buttons: ['Cancel', 'Stop'],
          defaultId: 0,
          cancelId: 0,
        });
        if (response !== 1) return service.read(key);
        service.checkSetup(key);
      }
      if (r.action === 'setup-terminal') {
        service.checkSetup(key);
        await openSetupTerminal(r.command);
        return service.read(key);
      }
      if (r.action === 'open-xcode') {
        service.checkSetup(key);
        const error = await shell.openPath('/Applications/Xcode.app');
        if (error)
          throw Error('Could not open Xcode. Check your Applications folder.');
        return service.read(key);
      }
      if (
        r.action === 'check-setup' ||
        r.action === 'install-helper' ||
        r.action === 'install-hub'
      ) {
        service.checkSetup(key);
        const hub = r.action === 'install-hub';
        if (r.action !== 'check-setup') {
          const { response } = await dialog.showMessageBox(entry.host, {
            type: 'question',
            message: hub
              ? 'Install Expo Device Hub?'
              : 'Install the device helper?',
            detail: hub
              ? 'Install expo-device-hub ' +
                expoHubVersion +
                ' with npm in ~/.kudium/tools/hub. Kudium will start a private local server for each virtual device you open. Install scripts are disabled.'
              : 'Kudium will use npm to install agent-device ' +
                deviceHelperVersion +
                ' in ~/.kudium/tools. Install scripts are disabled. This does not connect a phone.',
            buttons: ['Cancel', 'Install'],
            defaultId: 0,
            cancelId: 0,
          });
          if (response !== 1) return service.read(key);
          service.checkSetup(key);
        }
        const setup = await (r.action !== 'check-setup'
          ? installDeviceHelper(hub ? 'hub' : 'helper')
          : checkDeviceSetup());
        return { ...service.read(key), setup };
      }
      return service.request(key, r);
    });
  }
  const hide = () => service.hide(id);
  // Closing one of several windows hides it instead. A covered window also
  // emits 'hide', so only an actual close ends the connection.
  host.on('close', () => {
    setImmediate(() => {
      if (!host.isDestroyed() && !host.isVisible()) hide();
    });
  });
  host.webContents.on('did-start-navigation', (_event, _url, inPlace, main) => {
    if (main && !inPlace) hide();
  });
  host.webContents.on('render-process-gone', hide);
  host.once('closed', () => {
    hosts.delete(id);
    hide();
  });
}
