import { shell } from 'electron';
import { execFile } from 'child_process';
import { validActivitySound } from '../browser/activitySound';

/** Only allow built-in names; no shell commands or user-provided paths. */
export function playActivitySound(name: unknown) {
  if (
    process.platform !== 'darwin' ||
    name === 'system' ||
    !validActivitySound(name)
  ) {
    shell.beep();
    return;
  }
  execFile(
    '/usr/bin/afplay',
    [`/System/Library/Sounds/${name}.aiff`],
    { timeout: 5000 },
    (error) => {
      if (error) shell.beep();
    }
  );
}
