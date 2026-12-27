/** @jest-environment node */
import { EventEmitter } from 'events';
import type { BrowserWindow } from 'electron';
import { installShellRecovery } from '../main/shellRecovery';

const fixture = () => {
  const webContents = Object.assign(new EventEmitter(), {
    getOSProcessId: () => 44,
    isDestroyed: () => false,
  });
  const host = Object.assign(new EventEmitter(), {
    id: 7, webContents, contentView: { children: [{}] },
    isDestroyed: () => false,
    loadURL: jest.fn().mockResolvedValue(undefined),
  });
  const report = jest.fn();
  const quitting = jest.fn(() => false);
  installShellRecovery(host as unknown as BrowserWindow, 'file:///shell', quitting, report);
  const crash = (reason = 'crashed') =>
    webContents.emit('render-process-gone', {}, { reason, exitCode: 9, url: 'private' });
  return { host, crash, report, quitting };
};

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

it('recovers the trusted document and logs only process details', async () => {
  const { host, crash, report } = fixture();
  crash('oom');
  await jest.runAllTimersAsync();
  expect(host.loadURL).toHaveBeenCalledWith('file:///shell');
  expect(report.mock.calls[0][1]).toEqual({
    windowId: 7, pid: 44, nativeViews: 1, reason: 'oom', exitCode: 9,
  });
});

it('bounds repeated crashes and allows recovery after a stable minute', async () => {
  const { host, crash } = fixture();
  for (let index = 0; index < 5; index += 1) {
    crash();
    await jest.runAllTimersAsync();
  }
  expect(host.loadURL).toHaveBeenCalledTimes(3);
  jest.advanceTimersByTime(60001);
  crash();
  await jest.runAllTimersAsync();
  expect(host.loadURL).toHaveBeenCalledTimes(4);
});

it('retries a failed load but stops when navigation supersedes it', async () => {
  const { host, crash } = fixture();
  host.loadURL.mockRejectedValueOnce(new Error('failed'))
    .mockRejectedValueOnce({ code: 'ERR_ABORTED' });
  crash();
  await jest.runAllTimersAsync();
  expect(host.loadURL).toHaveBeenCalledTimes(2);
});

it('leaves clean exits, manual reloads, closed windows and shutdown alone', async () => {
  const { host, crash, quitting } = fixture();
  crash('clean-exit');
  await jest.runAllTimersAsync();
  crash();
  host.webContents.emit('did-start-loading');
  await jest.runAllTimersAsync();
  crash();
  quitting.mockReturnValue(true);
  await jest.runAllTimersAsync();
  quitting.mockReturnValue(false);
  crash();
  host.emit('closed');
  await jest.runAllTimersAsync();
  expect(host.loadURL).not.toHaveBeenCalled();
});
