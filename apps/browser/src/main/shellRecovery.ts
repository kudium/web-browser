import type { BrowserWindow } from 'electron';
import { onWindowClosed } from './windowLifecycle';

const delays = [150, 750, 2500];
const burstMs = 60_000;

/** Reload only the trusted interface. Native site views and window registrations
 * belong to the main process and must survive the renderer being replaced. */
export function installShellRecovery(
  host: BrowserWindow,
  documentURL: string,
  quitting: () => boolean,
  report: (event: string, fields: Record<string, string | number>) => void,
) {
  const contents = host.webContents;
  const windowId = host.id;
  let pid = contents.getOSProcessId();
  let attempts: number[] = [];
  let pending: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  const stopped = () => quitting() || host.isDestroyed() || contents.isDestroyed();
  const cancel = () => {
    if (pending) clearTimeout(pending);
    pending = undefined;
  };
  contents.on('did-start-loading', cancel);
  contents.on('did-finish-load', () => {
    pid = contents.getOSProcessId();
  });
  onWindowClosed(host, cancel);
  contents.on('render-process-gone', (_, { reason, exitCode }) => {
    if (reason === 'clean-exit' || stopped()) return;
    const crash = ++generation;
    cancel();
    report('Browser interface process exited', {
      windowId, pid, reason, exitCode, nativeViews: host.contentView.children.length,
    });
    const schedule = () => {
      if (stopped() || crash !== generation) return;
      const now = Date.now();
      attempts = attempts.filter(time => now - time < burstMs);
      const delay = delays[attempts.length];
      if (delay === undefined) {
        report('Browser interface recovery limit reached', { windowId });
        return;
      }
      pending = setTimeout(async () => {
        pending = undefined;
        if (stopped() || crash !== generation) return;
        attempts.push(Date.now());
        try {
          await host.loadURL(documentURL);
          if (!stopped() && crash === generation)
            report('Browser interface reloaded', { windowId, pid });
        } catch (error) {
          // A newer navigation or crash owns recovery if this load was aborted.
          if (stopped() || crash !== generation || (error as NodeJS.ErrnoException)?.code === 'ERR_ABORTED') return;
          report('Browser interface reload failed', { windowId });
          schedule();
        }
      }, delay);
    };
    schedule();
  });
}
