/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BrowserLockService } from '../main/browserLockService';
import {
  browserAIBlocked,
  browserAISignal,
  onBrowserAIBlocked,
  requireBrowserAI,
  setBrowserLockAccess,
} from '../main/browserLockAccess';

let dir: string;
let file: string;
const live = () => true;
const setup = {
  action: 'save',
  passcode: '',
  next: 'first passcode',
  touchID: false,
  allowAI: false,
} as const;
const unlock = { action: 'unlock', passcode: 'first passcode' } as const;
const biometric = {
  available: jest.fn(() => true),
  prompt: jest.fn(async () => {}),
};
const load = () =>
  new BrowserLockService(file, biometric, (state) =>
    setBrowserLockAccess(state.locked, state.allowAI),
  );
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-lock-'));
  file = path.join(dir, 'browser-lock.json');
  biometric.available.mockReturnValue(true);
  biometric.prompt.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  setBrowserLockAccess(false, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

it('keeps a private verifier, locks on restart, and authenticates changes and removal', async () => {
  const s = load();
  expect(s.state().enabled).toBe(false);
  await expect(s.request({ ...setup, next: 'short' }, live)).rejects.toThrow(
    /6 to 128/,
  );
  await s.request(setup, live);
  expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  expect(fs.readFileSync(file, 'utf8')).not.toContain(setup.next);
  const restart = load();
  expect(restart.state()).toMatchObject({ locked: true, allowAI: false });
  expect(JSON.stringify(restart.state())).not.toContain('verifier');
  await expect(restart.request(setup, live)).rejects.toThrow();
  await expect(
    restart.request({ ...unlock, passcode: 'incorrect' }, live),
  ).rejects.toThrow(/Incorrect/);
  expect(restart.state().locked).toBe(true);
  await restart.request(unlock, live);
  await expect(
    restart.request({ ...setup, passcode: 'incorrect', allowAI: true }, live),
  ).rejects.toThrow();
  expect(restart.state().allowAI).toBe(false);
  await restart.request(
    { ...setup, passcode: setup.next, next: 'new passcode', allowAI: true },
    live,
  );
  await expect(
    restart.request({ action: 'disable', passcode: setup.next }, live),
  ).rejects.toThrow();
  await restart.request({ action: 'disable', passcode: 'new passcode' }, live);
  expect(load().state().enabled).toBe(false);
});

it('revokes stale authentication on OS lock, rejects overlap and supports passcode fallback', async () => {
  const s = load();
  await s.request({ ...setup, touchID: true }, live);
  s.lock();
  let finish!: () => void;
  biometric.prompt.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const pending = s.request({ action: 'touch' }, live);
  await expect(s.request(unlock, live)).rejects.toThrow(/already/);
  s.lock();
  finish();
  await expect(pending).rejects.toThrow(/again/);
  biometric.prompt.mockRejectedValueOnce(new Error());
  await expect(s.request({ action: 'touch' }, live)).rejects.toThrow(
    /cancelled/,
  );
  expect(s.state().locked).toBe(true);
  await s.request({ action: 'touch' }, live);
  expect(s.state().locked).toBe(false);
  s.lock();
  biometric.available.mockReturnValue(false);
  await expect(s.request({ action: 'touch' }, live)).rejects.toThrow(
    /unavailable/,
  );
  await s.request(unlock, live);
  expect(s.state().locked).toBe(false);
});

it('rejects disabled biometrics, stale windows and invalid files without resetting protection', async () => {
  const s = load();
  await s.request(setup, live);
  s.lock();
  await expect(s.request({ action: 'touch' }, live)).rejects.toThrow();
  expect(biometric.prompt).not.toHaveBeenCalled();
  let current = true;
  const pending = s.request(unlock, () => current);
  current = false;
  await expect(pending).rejects.toThrow();
  fs.writeFileSync(file, '{}');
  const damaged = load();
  expect(damaged.state()).toMatchObject({ locked: true, allowAI: false });
  await expect(damaged.request(unlock, live)).rejects.toThrow(/unreadable/);
  expect(fs.readFileSync(file, 'utf8')).toBe('{}');
});

it('delays repeated failed attempts across restarts', async () => {
  const s = load();
  await s.request(setup, live);
  s.lock();
  for (let i = 0; i < 5; i++) {
    await expect(
      s.request({ ...unlock, passcode: 'incorrect' }, live),
    ).rejects.toThrow(/Incorrect/);
  }
  await expect(load().request(unlock, live)).rejects.toThrow(/seconds/);
});

it('aborts previous AI access and keeps it revoked after unlock, unless explicitly allowed', async () => {
  const s = load();
  const stop = jest.fn();
  const dispose = onBrowserAIBlocked(stop);
  try {
    const signal = browserAISignal();
    await s.request(setup, live);
    s.lock();
    s.lock();
    expect(browserAIBlocked()).toBe(true);
    expect(signal.aborted).toBe(true);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(requireBrowserAI).toThrow(/locked/);
    await s.request(unlock, live);
    const current = browserAISignal();
    expect(signal.aborted).toBe(true);
    await s.request(
      { ...setup, passcode: setup.next, next: undefined, allowAI: true },
      live,
    );
    s.lock();
    expect(current.aborted).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(requireBrowserAI).not.toThrow();
  } finally {
    dispose();
  }
});

it('persists authenticated timing choices and keeps the original defaults for older profiles', async () => {
  const s = load();
  await s.request(
    { ...setup, idleMinutes: 17, screenDelayMinutes: null },
    live,
  );
  expect(load().state()).toMatchObject({
    idleMinutes: 17,
    screenDelayMinutes: null,
  });
  for (const value of [-1, 1.5, 1441, NaN]) {
    await expect(
      s.request({ ...setup, passcode: setup.next, idleMinutes: value }, live),
    ).rejects.toThrow(/minutes/);
  }
  expect(load().state()).toMatchObject({
    idleMinutes: 17,
    screenDelayMinutes: null,
  });
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete old.idleMinutes;
  delete old.screenDelayMinutes;
  fs.writeFileSync(file, JSON.stringify(old));
  expect(load().state()).toMatchObject({
    locked: true,
    idleMinutes: 0,
    screenDelayMinutes: 0,
  });
});
