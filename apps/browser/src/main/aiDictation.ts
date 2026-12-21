import { execFile } from 'child_process';
import { systemPreferences } from 'electron';
import { helperPath } from './aiApple';

type Result = {
  ready?: boolean;
  install?: boolean;
  text?: string;
  error?: string;
};
let running = false;

export async function dictate(
  action: unknown,
  audio?: unknown,
): Promise<Result> {
  if (action !== 'check' && action !== 'install' && action !== 'audio')
    throw Error('Invalid dictation action.');
  if (
    action === 'audio' &&
    (!(audio instanceof Uint8Array) ||
      !audio.length ||
      audio.length > 8000000 ||
      audio.length % 2)
  )
    throw Error('Invalid recording.');
  if (running) throw Error('Dictation is already busy.');
  running = true;
  try {
    const result = await new Promise<Result>((resolve, reject) => {
      const child = execFile(
        helperPath(),
        ['--dictate', '--' + action],
        {
          timeout: action === 'install' ? 600000 : 90000,
          maxBuffer: 256 * 1024,
        },
        (err, stdout) => {
          try {
            resolve(JSON.parse(stdout));
          } catch {
            reject(
              Error(
                err?.killed
                  ? 'Dictation timed out.'
                  : 'Dictation requires an Apple Silicon Mac with macOS 26 or later.',
              ),
            );
          }
        },
      );
      child.stdin
        ?.on('error', () => {})
        .end(action === 'audio' ? (audio as Uint8Array) : undefined);
    });
    if (
      result.ready &&
      !(await systemPreferences.askForMediaAccess('microphone'))
    ) {
      return {
        error:
          'Allow microphone access for Kudium in System Settings, then try again.',
      };
    }
    return result;
  } finally {
    running = false;
  }
}
