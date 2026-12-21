import { EventEmitter } from 'node:events';
import { dialog, utilityProcess, type BrowserWindow } from 'electron';
import { naturalVoice } from '../main/naturalVoice';

jest.mock('electron', () => ({
  app: { getPath: () => '/tmp' },
  dialog: { showMessageBox: jest.fn() },
  utilityProcess: { fork: jest.fn() },
}));

const owner = {} as BrowserWindow;
const active = () => true;
const request = {
  action: 'synthesize',
  text: 'Read this paragraph.',
  voice: 'af_heart',
};

it.each([
  { text: '' },
  { text: 'x'.repeat(301) },
  { voice: 'unknown' },
  { speed: NaN },
  { speed: 2.1 },
  { action: 'fetch' },
])('rejects invalid speech input %p', async (patch) => {
  await expect(
    naturalVoice(owner, { ...request, ...patch }, active),
  ).rejects.toThrow();
  expect(utilityProcess.fork).not.toHaveBeenCalled();
});

it('does not download when confirmation is declined or the originating panel changes', async () => {
  (dialog.showMessageBox as jest.Mock)
    .mockResolvedValueOnce({ response: 1 })
    .mockResolvedValueOnce({ response: 0 });
  for (const valid of [true, false]) {
    await expect(
      naturalVoice(owner, { action: 'install' }, () => valid),
    ).resolves.toMatchObject({ installed: false });
  }
  expect(utilityProcess.fork).not.toHaveBeenCalled();
});

it('bounds concurrent synthesis and drops results for stale panels', async () => {
  const worker = Object.assign(new EventEmitter(), {
    postMessage: jest.fn(),
    kill: jest.fn(),
  });
  (utilityProcess.fork as jest.Mock).mockReturnValue(worker);
  let visible = true;
  const first = naturalVoice(owner, request, () => visible);
  expect(worker.postMessage).toHaveBeenCalledWith({ ...request, speed: 1 });
  await expect(naturalVoice(owner, request, active)).rejects.toThrow('busy');
  visible = false;
  worker.emit('message', { installed: true });
  await expect(first).rejects.toThrow('no longer active');
  const second = naturalVoice(owner, { ...request, speed: 1.5 }, active);
  worker.emit('message', {
    installed: true,
    samples: new Float32Array([0.1]),
    sampleRate: 24000,
  });
  await expect(second).resolves.toMatchObject({
    installed: true,
    sampleRate: 24000,
  });
});
