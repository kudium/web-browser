import { randomUUID, webcrypto } from 'node:crypto';
import { clipboard, dialog } from 'electron';
import type {
  BrowserWindow,
  ContextMenuParams,
  MenuItemConstructorOptions,
  WebContents,
} from 'electron';
import { generatePassword } from '../browser/passwordManager';
import {
  captureActionField,
  fillActionField,
  readActionFieldContext,
} from './hookActionField';

// Separate from hook actions, so their field snapshots cannot overwrite this one.
const WORLD = 1114;
const lifetimes = new WeakMap<WebContents, () => void>();

/** Capture only a field handle. Generation and clipboard access happen on choice. */
export function passwordGenerationMenu(
  window: BrowserWindow,
  contents: WebContents,
  params: ContextMenuParams,
  available: () => boolean = () => true,
): MenuItemConstructorOptions {
  lifetimes.get(contents)?.();
  const token = randomUUID();
  const url = contents.getURL();
  let active = true;
  let timer: ReturnType<typeof setTimeout>;
  const current = () =>
    active &&
    !contents.isDestroyed() &&
    !window.isDestroyed() &&
    contents.getURL() === url &&
    available();
  const stop = () => {
    active = false;
    clearTimeout(timer);
    contents.removeListener('did-start-navigation', stop);
    contents.removeListener('destroyed', stop);
    if (lifetimes.get(contents) === stop) lifetimes.delete(contents);
  };
  contents.on('did-start-navigation', stop);
  contents.once('destroyed', stop);
  timer = setTimeout(stop, 60000);
  timer.unref();
  lifetimes.set(contents, stop);
  const passwordField =
    params.isEditable &&
    params.formControlType === 'input-password' &&
    (!params.frame || params.frame === contents.mainFrame) &&
    (!params.frameURL || params.frameURL === url);
  let captureTimer: ReturnType<typeof setTimeout> | undefined;
  const capture = passwordField
    ? Promise.race([
        Promise.resolve()
          .then(
            () =>
              current() &&
              captureActionField(contents, params, token, {
                clickedOnly: true,
                world: WORLD,
              }),
          )
          .catch(() => false),
        new Promise<false>((resolve) => {
          captureTimer = setTimeout(() => resolve(false), 60);
        }),
      ]).finally(() => {
        if (captureTimer) clearTimeout(captureTimer);
      })
    : Promise.resolve(false);
  return {
    label: 'Generate password',
    click: async () => {
      if (!current()) return;
      try {
        const captured = await capture;
        if (!current()) return;
        let length = 24;
        if (captured) {
          const { field } = await readActionFieldContext(
            contents,
            token,
            false,
            WORLD,
          );
          if (!current()) return;
          if (field.type !== 'password')
            throw new Error('Invalid password field.');
          length = Math.min(
            Math.max(24, field.minLength || 0),
            field.maxLength ?? 128,
            128,
          );
          if (length < 12 || length < (field.minLength || 0))
            throw new Error('Incompatible field limits.');
        }
        const password = generatePassword(
          webcrypto as unknown as Crypto,
          length,
        );
        if (!current()) return;
        if (captured)
          await fillActionField(contents, token, password, true, WORLD);
        else clipboard.writeText(password);
      } catch {
        if (current())
          await dialog.showMessageBox(window, {
            type: 'info',
            message: 'Couldn’t generate a password for this field',
            detail:
              'The field may have changed or its password requirements could not be met. Try again on the password field.',
            buttons: ['Done'],
          });
      } finally {
        stop();
      }
    },
  };
}
