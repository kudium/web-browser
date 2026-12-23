import {
  app,
  BrowserWindow,
  ipcMain,
  shell,
  dialog,
  powerMonitor,
} from 'electron';
import fs from 'fs';
import path from 'path';
import { setHookImageUploader, setHookPublisher, setHookAccountStatus } from '../hookMarketplace';
import { registerAccountRelay, notifyAccountRelayChanged } from '../accountRelay';
import {
  authenticatePersonalData,
  withPersonalData,
  personalDataRevision,
  passwordVault,
} from '../passwordManager';
import { AccountSyncScheduler } from './accountScheduler';
import { AccountSyncClient } from './accountClient';
import { personalDataForSync, type SyncedPersonalItem } from './personalData';
import { PasswordSyncScheduler } from './passwordScheduler';
import { safeStorage } from '../localStorage';
import {
  getBrowserPreferences,
  onBrowserPreferencesChanged,
  updateBrowserPreferences,
} from '../preferences';
import type {
  AccountSyncAction,
  AccountSyncInput,
} from '../../browser/accountSync';

export function registerAccountSync(
  trusted: (window: BrowserWindow) => boolean,
  main: (window: BrowserWindow) => boolean,
  secondary: (window: BrowserWindow) => boolean = () => false,
) {
  let client: AccountSyncClient | undefined;
  const schedule = new AccountSyncScheduler();
  let syncInFlight = false;
  let vaultRevision = 0;
  let stopVaultChanges: (() => void) | undefined;
  const passwordScheduler = new PasswordSyncScheduler();
  const personalScheduler = new PasswordSyncScheduler<SyncedPersonalItem>();
  const filename = () => path.join(app.getPath('userData'), 'account-sync.bin');
  const get = () => {
    if (!safeStorage.isEncryptionAvailable())
      throw new Error(
        'Enable secure local storage before connecting sync. Restart the browser to enable it.',
      );
    if (!client) {
      stopVaultChanges = passwordVault().onChange(() => {
        vaultRevision += 1;
      });
      client = new AccountSyncClient({
        load: () => {
          if (!fs.existsSync(filename())) return {};
          return JSON.parse(
            safeStorage.decryptString(fs.readFileSync(filename())),
          );
        },
        save: (value) => {
          const file = filename();
          fs.writeFileSync(
            `${file}.tmp`,
            safeStorage.encryptString(JSON.stringify(value)),
            { mode: 0o600 },
          );
          fs.renameSync(`${file}.tmp`, file);
        },
        accountChanged: notifyAccountRelayChanged,
        preferences: getBrowserPreferences,
        applyPreferences: updateBrowserPreferences,
        enable: () => {
          const { cloudSync } = getBrowserPreferences();
          updateBrowserPreferences({
            cloudSync: {
              ...cloudSync,
              enabled: true,
              provider: 'kudiumbrowser',
            },
          });
        },
        open: (url) => shell.openExternal(url),
        workspaceChanged: () => {
          for (const window of BrowserWindow.getAllWindows()) {
            if (!window.isDestroyed() && !window.webContents.isDestroyed() && main(window) && trusted(window))
              window.webContents.send('account-sync-workspace-changed');
          }
        },
      });
    }
    return client;
  };
  setHookImageUploader((bytes,signal)=>get().uploadHookImage(bytes,signal));
  setHookPublisher((data) => get().publishHook(data));
  const releaseAccountRelay = registerAccountRelay(() => get().createRelayDevice(), () => {
    if (!safeStorage.isEncryptionAvailable()) return { available: false, signedIn: false, reason: 'Secure storage is unavailable. Resolve storage recovery in Preferences before connecting your account.' };
    try {
      const instance = get();
      const signedIn = instance.isAccountConnected();
      return { available: true, signedIn,
        ...(!signedIn && instance.status().connected
          ? { reason: 'Your account session expired. Sign in again in Preferences → Sync.' } : {}) };
    }
    catch { return { available: false, signedIn: false, reason: 'Your saved account could not be opened. Resolve storage recovery in Preferences before connecting.' }; }
  });
  setHookAccountStatus(() => {
    const status = get().status();
    return { signedIn: get().isAccountConnected(), email: status.email, accountId:get().hookAccountId() };
  });
  ipcMain.handle(
    'account-sync',
    async (event, action: AccountSyncAction, input: AccountSyncInput = {}) => {
      const owner = BrowserWindow.fromWebContents(event.sender);
      if (!owner || owner.webContents !== event.sender || event.senderFrame !== event.sender.mainFrame)
        throw new Error('Untrusted sync request.');
      // Only the saved workspace publishes and applies snapshots. A secondary
      // renderer may have just one group and must never replace the whole set.
      if (secondary(owner)) {
        if (action === 'network-restored') schedule.wake();
        else if (action !== 'status') throw new Error('Open Sync Preferences to manage your account.');
        return { ...get().status(), recoveryKey: undefined };
      }
      if (!trusted(owner)) throw new Error('Untrusted sync request.');
      if ((action === 'snapshot' || action === 'workspace-applied' || action === 'workspace-apply-failed') && !main(owner))
        throw new Error('Only the browser can publish its workspace.');
      if (
        action !== 'snapshot' &&
        action !== 'workspace-applied' &&
        action !== 'workspace-apply-failed' &&
        action !== 'network-restored' &&
        action !== 'status' &&
        main(owner)
      )
        throw new Error('Open Sync Preferences to manage your account.');
      if (!input || typeof input !== 'object' || Array.isArray(input))
        throw new Error('Invalid sync request');
      const instance = get();
      let operationMessage: string | undefined;
      if (action === 'status' && !main(owner)) {
        void instance.refreshAccountSession();
        await instance.autoUnlock();
      }
      if (action === 'sync-personal-data') {
        if (main(owner))
          throw new Error('Manage personal data in Preferences.');
        await authenticatePersonalData();
        const revision = personalDataRevision();
        const current = () =>
          !owner.isDestroyed() &&
          trusted(owner) &&
          personalDataRevision() === revision;
        if (!current())
          throw new Error('Window changed during authentication.');
        await instance.syncPersonalData(
          personalDataForSync(passwordVault().personalSyncRecords()),
          current,
        );
      } else if (action === 'sync-notes' || action === 'restore-notes') {
        if (
          action === 'sync-notes' &&
          passwordVault()
            .noteSummaries()
            .some((note) => note.sensitive)
        )
          await authenticatePersonalData();
        const revision = personalDataRevision();
        const current = () =>
          !owner.isDestroyed() &&
          trusted(owner) &&
          personalDataRevision() === revision;
        if (!current())
          throw new Error('Window changed during authentication.');
        if (action === 'sync-notes') {
          const notes = passwordVault()
            .noteSummaries()
            .map((summary) => {
              const item = passwordVault().edit(summary.id, summary.scope);
              return {
                id: item.id,
                title: item.title,
                notes: item.notes || '',
                ...(item.todo ? {todo:item.todo} : {}),
                scope: item.scope,
                sensitive: item.sensitive === true,
              };
            });
          await instance.syncNotes(notes, current);
        } else {
          if (typeof input.recordId !== 'string')
            throw new Error('Choose a notes backup.');
          const notes = await instance.restoreNotes(input.recordId);
          if (!current()) throw new Error('Window changed during restore.');
          if (notes.some((note) => note.sensitive))
            await authenticatePersonalData();
          if (!current()) throw new Error('Window changed during restore.');
          const imported = passwordVault().importNotes(notes);
          operationMessage = `${imported} notes restored. Existing notes were kept. AI access is off for restored notes.`;
        }
      } else if (
        action === 'sync-passwords' ||
        action === 'restore-passwords'
      ) {
        if (main(owner)) throw new Error('Manage passwords in Preferences.');
        instance.assertPasswordAccess();
        await authenticatePersonalData();
        const revision = personalDataRevision();
        if (owner.isDestroyed() || !trusted(owner))
          throw new Error('Window changed during authentication.');
        if (action === 'sync-passwords') {
          const items = withPersonalData((vault) =>
            vault
              .records()
              .filter(
                (item) =>
                  !item.scope &&
                  item.kind === 'login' &&
                  item.origin &&
                  item.password,
              )
              .map(({ title, origin, username, password }) => ({
                title,
                origin,
                username,
                password,
              })),
          );
          await instance.syncPasswords(items);
        } else {
          if (typeof input.recordId !== 'string')
            throw new Error('Choose a password snapshot.');
          const items = await instance.restorePasswords(input.recordId);
          if (
            owner.isDestroyed() ||
            !trusted(owner) ||
            personalDataRevision() !== revision
          )
            throw new Error('Window changed during import.');
          const imported = withPersonalData((vault) =>
            vault.importSyncedLogins(items),
          );
          operationMessage = `${imported} saved logins imported. Existing passwords were kept.`;
        }
      } else if (action === 'connect') {
        passwordScheduler.reset();
        personalScheduler.reset();
        await instance.connect(input.authMode);
      } else if (action === 'cancel') instance.cancel();
      else if (action === 'enable') await instance.enable(input);
      else if (action === 'unlock') await instance.recoverAccountKey();
      else if (action === 'reset-sync') {
        const revision = instance.connectionRevision();
        const answer = await dialog.showMessageBox(owner, {
          type: 'warning',
          buttons: ['Cancel', 'Reset cloud sync'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
          message: 'Reset cloud backups only?',
          detail:
            'This permanently deletes the cloud backups for this account and prepares cloud sync for a fresh backup. Local tabs, groups, notes, passwords and browsing data will not be changed or deleted. Your current local data can be uploaded when you enable sync again. Other devices must reconnect. Backups encrypted with a lost key cannot be recovered.',
        });
        if (answer.response !== 1) return instance.status();
        if (
          owner.isDestroyed() ||
          !trusted(owner) ||
          client !== instance ||
          revision !== instance.connectionRevision()
        )
          throw new Error('Your account changed. Try resetting again.');
        passwordScheduler.reset();
        personalScheduler.reset();
        updateBrowserPreferences({
          cloudSync: { ...getBrowserPreferences().cloudSync, enabled: false },
        });
        await instance.resetSync(true);
      } else if (action === 'disconnect') {
        passwordScheduler.reset();
        personalScheduler.reset();
        updateBrowserPreferences({
          cloudSync: { ...getBrowserPreferences().cloudSync, enabled: false },
        });
        await instance.disconnect();
      } else if (action === 'apply-preferences') {
        if (typeof input.recordId !== 'string')
          throw new Error('Choose a workspace.');
        updateBrowserPreferences(instance.remotePreferences(input.recordId));
      } else if (action === 'sync') await instance.sync(true);
      else if (action === 'snapshot') {
        if (instance.snapshot(input)) schedule.changed();
        const workspace = instance.continuedWorkspace();
        if (workspace) return workspace;
      } else if (action === 'workspace-applied') {
        if (typeof input.syncToken !== 'string') throw new Error('Invalid workspace sync token');
        instance.workspaceApplied(input.syncToken);
      } else if (action === 'workspace-apply-failed') {
        if (typeof input.syncToken !== 'string') throw new Error('Invalid workspace sync token');
        instance.workspaceApplyFailed(input.syncToken);
      } else if (action === 'network-restored') {
        if (!main(owner))
          throw new Error('Only the browser can report connectivity.');
        schedule.wake();
      } else if (action === 'restore') {
        if (typeof input.recordId !== 'string')
          throw new Error('Choose a workspace.');
        return instance.restore(input.recordId);
      } else if (action === 'delete-data') {
        passwordScheduler.reset();
        personalScheduler.reset();
        updateBrowserPreferences({
          cloudSync: { ...getBrowserPreferences().cloudSync, enabled: false },
        });
        await instance.deleteData();
        await instance.disconnect();
      } else if (action !== 'status') throw new Error('Invalid sync action');
      const status = instance.status();
      if (operationMessage) status.message = operationMessage;
      // Only the settings window needs the recovery key for explicit setup.
      if (main(owner)) return { ...status, recoveryKey: undefined };
      return status;
    },
  );

  let lastPasswords = 0;
  let lastPoll = 0;
  const timer = setInterval(() => {
    if (!client) return;
    const now = Date.now();
    void client.refreshAccountSession();
    if (now - lastPoll >= client.pollingInterval()) {
      lastPoll = now;
      client.poll().catch(() => {});
    }
    if (now - lastPasswords >= 5000) {
      lastPasswords = now;
      const instance = client;
      const revision = personalDataRevision();
      const dataRevision = vaultRevision;
      const current = () => {
        const settings = getBrowserPreferences().cloudSync;
        const status = instance.status();
        return (
          client === instance &&
          status.connected &&
          status.phase === 'ready' &&
          settings.enabled &&
          settings.provider === 'kudiumbrowser' &&
          Boolean(settings.categories.passwords) &&
          personalDataRevision() === revision &&
          vaultRevision === dataRevision &&
          !passwordVault().status().locked
        );
      };
      personalScheduler
        .tick({
          revision: dataRevision,
          current: () => {
            const settings = getBrowserPreferences().cloudSync;
            const status = instance.status();
            return (
              client === instance &&
              status.connected &&
              status.phase === 'ready' &&
              settings.enabled &&
              settings.provider === 'kudiumbrowser' &&
              Boolean(settings.categories.personalData) &&
              personalDataRevision() === revision &&
              vaultRevision === dataRevision &&
              !passwordVault().status().locked
            );
          },
          read: () =>
            personalDataForSync(passwordVault().personalSyncRecords()),
          upload: (items, guard) => instance.syncPersonalData(items, guard),
        })
        .catch(() => {});
      passwordScheduler
        .tick({
          revision: dataRevision,
          current,
          read: () => {
            if (!current()) return undefined;
            return passwordVault()
              .records()
              .filter(
                (item) =>
                  !item.scope &&
                  item.kind === 'login' &&
                  item.origin &&
                  item.password,
              )
              .map(({ title, origin, username, password }) => ({
                title,
                origin,
                username,
                password,
              }));
          },
          upload: (items, guard) => instance.syncPasswords(items, guard),
        })
        .catch(() => {});
    }
    const settings = getBrowserPreferences().cloudSync;
    const status = client.status();
    if (
      settings.enabled &&
      settings.provider === 'kudiumbrowser' &&
      status.connected &&
      (status.phase === 'ready' || status.phase === 'error') &&
      !syncInFlight &&
      schedule.due(
        now,
        !BrowserWindow.getFocusedWindow() ||
          powerMonitor.getSystemIdleTime() >= 300,
        client.nextRetryAt(),
      )
    ) {
      const instance = client;
      const revision = schedule.start(now);
      syncInFlight = true;
      instance
        .sync()
        .then((success) => {
          if (client === instance) schedule.finished(revision, success);
          return success;
        })
        .finally(() => {
          syncInFlight = false;
        })
        .catch(() => {});
    }
  }, 1000);
  timer.unref();
  const wake = () => {
    if (client) { schedule.wake(); void client.refreshAccountSession(true); }
  };
  const focused = (_event: Electron.Event, window: BrowserWindow) => {
    if (main(window) && trusted(window)) wake();
  };
  app.on('browser-window-focus', focused);
  let stopped = false;
  app
    .whenReady()
    .then(() => !stopped && powerMonitor.on('resume', wake))
    .catch(() => {});
  let previousSyncSettings = JSON.stringify(getBrowserPreferences().cloudSync);
  onBrowserPreferencesChanged(() => {
    const settings = JSON.stringify(getBrowserPreferences().cloudSync);
    const settingsChanged = settings !== previousSyncSettings;
    previousSyncSettings = settings;
    if (settingsChanged) {
      client?.pause();
      passwordScheduler.reset();
      personalScheduler.reset();
    }
    const workspaceChanged = client?.workspaceChanged();
    if (settingsChanged || workspaceChanged) {
      schedule.changed();
      if (workspaceChanged) client?.pause();
    }
  });
  app.once('will-quit', () => {
    releaseAccountRelay();
    stopped = true;
    passwordScheduler.reset();
    personalScheduler.reset();
    clearInterval(timer);
    stopVaultChanges?.();
    app.removeListener('browser-window-focus', focused);
    powerMonitor.removeListener('resume', wake);
    client?.pause();
  });
}
