import { EventEmitter } from 'node:events';
import type { BrowserWindow, WebContents } from 'electron';
import { passages } from '../browser/readAloud';
import { readAloud } from '../main/readAloud';

jest.mock('../main/naturalVoice', () => ({ naturalVoice: jest.fn() }));

test('long passages preserve text, sentence ends and surrogate pairs', () => {
  const sentence = 'This is a complete sentence with a natural place to pause.';
  const result = passages(
    sentence +
      ' ' +
      'word '.repeat(60) +
      '\n' +
      'a'.repeat(239) +
      '🌊' +
      'x'.repeat(25),
  );
  expect(result[0]).toBe(sentence);
  expect(result.every((text) => text.length <= 240)).toBe(true);
  expect(result.some((text) => text.startsWith('🌊'))).toBe(true);
});

function fixture() {
  const host = Object.assign(new EventEmitter(), {
    send: jest.fn(),
    isDestroyed: () => false,
    ipc: { handle: jest.fn(), removeHandler: jest.fn() },
  });
  const owner = { webContents: host } as unknown as BrowserWindow;
  const page = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    getTitle: () => 'Example',
    executeJavaScriptInIsolatedWorld: jest.fn(),
  });
  return {
    host,
    page,
    read: (selection = '') =>
      readAloud(
        owner,
        page as unknown as WebContents,
        'source',
        selection,
        () => true,
      ),
  };
}

test('selection bypasses extraction and navigation stops playback', async () => {
  const { page, host, read } = fixture();
  await read('Only this');
  expect(page.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled();
  const reading = host.send.mock.calls.at(-1)?.[1];
  expect(reading).toMatchObject({ text: 'Only this', selection: true });
  page.emit('did-start-navigation', {}, 'other', false, true);
  expect(host.send).toHaveBeenLastCalledWith('reader-state', {
    stop: reading.token,
  });
  expect(host.ipc.removeHandler).toHaveBeenCalledWith('reader-speech');
});

test('late extraction cannot replace a more recent selection', async () => {
  const { page, host, read } = fixture();
  let resolve!: (data: unknown) => void;
  page.executeJavaScriptInIsolatedWorld.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const prior = read();
  await read('New selection');
  resolve({ text: 'Stale', lang: 'en' });
  await prior;
  expect(host.send.mock.calls.at(-1)?.[1].text).toBe('New selection');
});
