import type { BrowserWindow, Input, WebContents } from 'electron';
import type { BrowserShortcut } from '../browser/contracts';

/** Observe modifiers without consuming input or starting renderer/IPC probes. */
export function registerShortcutHintInput(
  contents: WebContents,
  send: (action: BrowserShortcut) => void,
  mac = process.platform === 'darwin',
  host?: BrowserWindow,
) {
  let held = false;
  const reset = () => {
    if (!held) return;
    held = false;
    send('shortcut-hints-end');
  };
  const input = (_event: unknown, value: Input) => {
    const modifier = mac ? 'Meta' : 'Control';
    const isModifier =
      value.key === modifier ||
      value.code === `${modifier}Left` ||
      value.code === `${modifier}Right`;
    if (
      (value.type === 'keyUp' && isModifier) ||
      !(mac ? value.meta : value.control) ||
      value.key === 'Escape'
    ) {
      reset();
      return;
    }
    if (value.type === 'keyDown' && !held) {
      held = true;
      send('shortcut-hints-start');
    }
  };
  contents.on('before-input-event', input);
  contents.on('blur', reset);
  host?.on('blur', reset);
  const dispose = () => {
    reset();
    contents.removeListener('before-input-event', input);
    contents.removeListener('blur', reset);
    host?.removeListener('blur', reset);
  };
  return Object.assign(dispose, { reset });
}
