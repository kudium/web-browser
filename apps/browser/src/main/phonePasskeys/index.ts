import { shell } from 'electron';
import type { BrowserWindow } from 'electron';
import { encode } from 'uqr';
import { showBrowserDialog, type DialogProgress } from '../dialogs';
import { askPhone } from './connection';
import { findNearbyPhone } from './nearby';
import { PhoneInvitation } from './protocol';
import {
  type PhoneCredential,
  type PhoneFailure,
  type PhoneRequest,
  PhonePasskeyError,
  phoneRequestSchema,
  relyingPartyId,
} from './webauthn';

export { phonePasskeysAvailable } from './nearby';

export type PhoneResult =
  { credential: PhoneCredential } | { error: 'InvalidStateError' };

const BLUETOOTH_SETTINGS =
  'x-apple.systempreferences:com.apple.preference.security?Privacy_Bluetooth';

/** A page supplies this request, so accept only what its origin may ask for. */
export function readPhoneRequest(
  value: unknown,
  operation: 'get' | 'create',
  origin: string,
): PhoneRequest | undefined {
  const { data } = phoneRequestSchema.safeParse(value);
  return data?.operation === operation && relyingPartyId(origin, data.rpId)
    ? data
    : undefined;
}

/** Always dark on white: many cameras cannot read an inverted code. */
export function codeImage(text: string) {
  const { data, size } = encode(text, { ecc: 'L', border: 4 });
  let path = '';
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-hidden="true"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#000" d="${path}"/></svg>`;
}

export function phoneFailureMessage(
  reason: PhoneFailure,
  operation: 'get' | 'create',
): { message: string; detail: string; action: 'retry' | 'settings' | 'none' } {
  switch (reason) {
    case 'bluetooth-off':
      return {
        message: 'Turn on Bluetooth',
        detail: 'Kudium uses Bluetooth to check that your phone is nearby.',
        action: 'retry',
      };
    case 'bluetooth-denied':
      return {
        message: 'Allow Bluetooth for Kudium',
        detail:
          'Turn it on in Privacy & Security, then try again.',
        action: 'settings',
      };
    case 'bluetooth-unavailable':
      return {
        message: 'Bluetooth is not available',
        detail: 'This Mac cannot check that your phone is nearby.',
        action: 'none',
      };
    case 'no-passkey':
      return {
        message: 'No passkey on this phone',
        detail: 'Try another phone, or use another sign-in method.',
        action: 'retry',
      };
    case 'declined':
      return {
        message:
          operation === 'create' ? 'Passkey was not added' : 'Passkey not used',
        detail: 'The request was canceled or timed out on your phone.',
        action: 'retry',
      };
    case 'unsupported':
      return {
        message: 'This phone cannot complete the request',
        detail: 'Try another phone, or use another sign-in method.',
        action: 'retry',
      };
    default:
      return {
        message: 'Could not connect to your phone',
        detail:
          'Check that both devices are online with Bluetooth on, then try again.',
        action: 'retry',
      };
  }
}

/** Shows one code and resolves when the phone answers or the user cancels. */
async function attempt(
  owner: BrowserWindow,
  request: PhoneRequest,
  origin: string,
  signal: AbortSignal,
): Promise<PhoneCredential | undefined> {
  const { host } = new URL(origin);
  const invitation = new PhoneInvitation(request.operation);
  const controller = new AbortController();
  const stop = () => controller.abort(signal.reason);
  signal.addEventListener('abort', stop, { once: true });
  if (signal.aborted) stop();
  let update: ((state: DialogProgress) => void) | undefined;
  let state: DialogProgress | undefined;
  const show = (next: DialogProgress) => {
    state = next;
    update?.(next);
  };
  const answer = (async () => {
    const advert = await findNearbyPhone(
      (data) => invitation.readAdvert(data),
      controller.signal,
    );
    show({
      message: 'Connecting to your phone',
      detail: 'Keep your phone nearby.',
      working: true,
    });
    return askPhone(
      invitation,
      advert,
      request,
      origin,
      controller.signal,
      () =>
        show({
          message: 'Continue on your phone',
          detail:
            request.operation === 'create'
              ? `Follow the steps on your phone to save a passkey for ${host}.`
              : `Follow the steps on your phone to sign in to ${host}.`,
          working: true,
        }),
    );
  })();
  const sheet = new AbortController();
  try {
    const canceled = showBrowserDialog(owner, {
      title: 'Passkey',
      eyebrow: host,
      message: 'Scan with your phone',
      detail: 'Use your camera, with Bluetooth on for both devices.',
      code: {
        svg: codeImage(invitation.code()),
        label: 'QR code to connect your phone',
      },
      live: (change) => {
        update = change;
        if (state) change(state);
      },
      buttons: ['Cancel'],
      cancelId: 0,
      defaultId: 0,
      signal: sheet.signal,
    }).then(() => undefined);
    return await Promise.race([answer, canceled]);
  } finally {
    // Also ends the Bluetooth scan and connection when the user cancels.
    controller.abort(new Error('Canceled'));
    sheet.abort();
    signal.removeEventListener('abort', stop);
    answer.catch(() => {});
  }
}

/** Resolves with nothing when the user gives up or the page goes away. */
export async function usePhonePasskey(
  owner: BrowserWindow,
  request: PhoneRequest,
  origin: string,
  signal: AbortSignal,
): Promise<PhoneResult | undefined> {
  while (!signal.aborted) {
    let reason: PhoneFailure;
    try {
      // Each attempt uses a new code. An old one must not connect again.
      const credential = await attempt(owner, request, origin, signal);
      return credential && !signal.aborted ? { credential } : undefined;
    } catch (error) {
      if (signal.aborted) return undefined;
      reason = error instanceof PhonePasskeyError ? error.reason : 'connection';
    }
    if (reason === 'exists') return { error: 'InvalidStateError' };
    const { action, message, detail } = phoneFailureMessage(
      reason,
      request.operation,
    );
    const label = { retry: 'Try again', settings: 'Open Settings', none: '' }[
      action
    ];
    const { response } = await showBrowserDialog(owner, {
      title: 'Passkey',
      eyebrow: new URL(origin).host,
      message,
      detail,
      buttons: ['Done', ...(label ? [label] : [])],
      cancelId: 0,
      signal,
    });
    if (response !== 1) return undefined;
    if (action === 'settings') {
      await shell.openExternal(BLUETOOTH_SETTINGS);
      return undefined;
    }
  }
  return undefined;
}
