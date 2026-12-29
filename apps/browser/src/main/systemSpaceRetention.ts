import path from 'path';
import { app } from 'electron';
import { retentionCutoff } from '../browser/systemSpaceRetention';
import { browserActivity } from './activity';
import { AIAuditLog, AI_AUDIT_FILE } from './aiAudit';
import { safeStorage } from './localStorage';
import {
  getBrowserPreferences,
  onBrowserPreferencesChanged,
} from './preferences';
import { pruneBrowsingHistory } from './history';
import { expireAIDownloads, pruneDownloadHistory } from './downloads';

/** Encrypted records need secure storage; the AI run log is plain text. */
function pruneLogs() {
  const { activityRetentionDays, auditRetentionDays } = getBrowserPreferences();
  if (safeStorage.isEncryptionAvailable())
    browserActivity().prune(retentionCutoff(activityRetentionDays));
  new AIAuditLog(path.join(app.getPath('userData'), AI_AUDIT_FILE)).prune(
    auditRetentionDays
  );
}

export function registerSystemSpaceRetention(storageReady?: Promise<void>) {
  let running = false;
  let again = false;
  let stopped = false;
  const cleanup = async () => {
    if (stopped) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        try {
          await expireAIDownloads();
        } catch (error) {
          console.error('AI download cleanup failed:', error);
        }
        if (stopped) return;
        const days = getBrowserPreferences().systemSpaceRetentionDays;
        try {
          await pruneBrowsingHistory(days);
        } catch (error) {
          console.error('Automatic history cleanup failed:', error);
        }
        try {
          if (!stopped)
            pruneDownloadHistory(
              getBrowserPreferences().systemSpaceRetentionDays
            );
        } catch (error) {
          console.error('Automatic download record cleanup failed:', error);
        }
        try {
          if (!stopped) pruneLogs();
        } catch (error) {
          console.error('Automatic activity and AI log cleanup failed:', error);
        }
      } while (again && !stopped);
    } finally {
      running = false;
    }
  };
  const unsubscribe = onBrowserPreferencesChanged(() => {
    void cleanup();
  });
  const timer = setInterval(() => {
    void cleanup();
  }, 60 * 60 * 1000);
  timer.unref();
  app
    .whenReady()
    .then(() => cleanup())
    .catch((error) =>
      console.error('Automatic record cleanup could not start:', error)
    );
  // Saved activity can only be read once secure storage has started.
  void storageReady?.then(cleanup);
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    unsubscribe();
    app.removeListener('will-quit', stop);
  };
  app.once('will-quit', stop);
  return stop;
}
