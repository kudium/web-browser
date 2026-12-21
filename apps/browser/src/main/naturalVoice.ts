import { app, dialog, utilityProcess, type BrowserWindow } from 'electron';
import path from 'node:path';

interface SpeechResult {
  installed: boolean;
  error?: string;
  samples?: Float32Array;
  sampleRate?: number;
  voices?: typeof voices;
}
const voices = [
  { id: 'af_heart', name: 'Heart', lang: 'en-US' },
  { id: 'am_michael', name: 'Michael', lang: 'en-US' },
  { id: 'bf_emma', name: 'Emma', lang: 'en-GB' },
  { id: 'bm_george', name: 'George', lang: 'en-GB' },
];
let worker: Electron.UtilityProcess | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;
let busy = false;
function dispose() {
  clearTimeout(idle);
  worker?.kill();
  worker = undefined;
}
function run(action: string, text?: string, voice?: string, speed?: number) {
  clearTimeout(idle);
  if (!worker) {
    worker = utilityProcess.fork(
      path.join(__dirname, 'naturalVoiceWorker.cjs'),
      [path.join(app.getPath('userData'), 'speech', 'kokoro')],
      { serviceName: 'Kudium natural speech' },
    );
    const instance = worker;
    instance.once('exit', () => {
      if (worker === instance) worker = undefined;
    });
  }
  const child = worker;
  return new Promise<SpeechResult>((resolve, reject) => {
    const timeout = setTimeout(
      () => {
        cleanup();
        dispose();
        reject(Error('Natural speech timed out. Try again.'));
      },
      action === 'install' ? 360000 : 60000,
    );
    function cleanup() {
      clearTimeout(timeout);
      child.removeListener('message', result);
      child.removeListener('exit', failed);
      idle = setTimeout(dispose, 120000);
    }
    function failed() {
      cleanup();
      reject(Error('Natural speech stopped. Try again.'));
    }
    function result(data: SpeechResult) {
      cleanup();
      if (data.error) reject(Error(data.error));
      else resolve({ ...data, voices });
    }
    child.once('message', result);
    child.once('exit', failed);
    child.postMessage({ action, text, voice, speed });
  });
}

export async function naturalVoice(
  owner: BrowserWindow,
  request: {
    action: unknown;
    text?: unknown;
    voice?: unknown;
    speed?: unknown;
  },
  available: () => boolean,
) {
  const { action, text, voice, speed = 1 } = request;
  if (action !== 'status' && action !== 'install' && action !== 'synthesize')
    throw Error('Unknown speech operation.');
  if (
    action === 'synthesize' &&
    (typeof text !== 'string' ||
      !text.trim() ||
      text.length > 300 ||
      typeof speed !== 'number' ||
      !Number.isFinite(speed) ||
      speed < 0.75 ||
      speed > 2 ||
      !voices.some((v) => v.id === voice))
  )
    throw Error('Choose an available voice and provide 1–300 characters.');
  if (busy) throw Error('Natural speech is busy. Try again shortly.');
  busy = true;
  try {
    if (action === 'install') {
      const { response } = await dialog.showMessageBox(owner, {
        type: 'question',
        message: 'Download natural English voices?',
        detail:
          'Kudium will download the 92 MB Kokoro model from Hugging Face. Speech is generated on this device. Page text stays on your Mac.',
        buttons: ['Download', 'Cancel'],
        cancelId: 1,
        defaultId: 1,
      });
      if (response !== 0 || !available()) return { installed: false, voices };
    }
    const result = await run(
      action,
      action === 'synthesize' ? (text as string) : undefined,
      action === 'synthesize' ? (voice as string) : undefined,
      action === 'synthesize' ? (speed as number) : undefined,
    );
    if (!available()) throw Error('The reader is no longer active.');
    return result;
  } finally {
    busy = false;
  }
}
