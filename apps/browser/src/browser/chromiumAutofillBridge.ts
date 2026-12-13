/** Transport for the same isolated Autofill UI in an MV3 content script.
 * A future extension supplies its own privileged vault handler in the worker.
 * Never expose this transport, or vault responses, to the website's main world.
 */
export interface AutofillRuntime {
  id: string;
  sendMessage(message: unknown): Promise<unknown>;
  onMessage: {
    addListener(listener: (message: any, sender: {id?: string}) => void): void;
    removeListener(listener: (message: any, sender: {id?: string}) => void): void;
  };
}
export const chromiumAutofillRequests = new Set([
  'personal-data-autofill-availability',
  'personal-data-autofill-browse',
  'personal-data-autofill-browse-passwords',
  'personal-data-autofill-copy',
  'personal-data-autofill-disable-site',
  'personal-data-autofill-enabled',
  'personal-data-autofill-focus',
  'personal-data-autofill-login',
  'personal-data-autofill-manage',
  'personal-data-autofill-native-menu',
  'personal-data-autofill-password',
  'personal-data-autofill-popup-position',
  'personal-data-autofill-position',
  'personal-data-autofill-records',
  'personal-data-autofill-save-field',
  'personal-data-autofill-save-password',
  'personal-data-autofill-secret',
  'personal-data-login-candidate',
  'personal-data-login-dismiss',
  'personal-data-login-identity',
  'personal-data-login-pending',
  'personal-data-login-save',
]);
const events = new Set([
  'password-manager-locked',
  'personal-data-autofill-authenticating',
  'personal-data-autofill-command',
  'personal-data-autofill-enabled',
]);
export function createChromiumAutofillBridge(runtime: AutofillRuntime) {
  const listeners = new Map<string, Set<(...args: any[]) => void>>();
  let disposed = false;
  const receive = (message: any, sender: {id?: string}) => {
    if (disposed || sender.id !== runtime.id || message?.type !== 'kudium-autofill-event' || !Array.isArray(message.args)) return;
    for (const listener of listeners.get(message.channel) || []) listener(undefined, ...message.args);
  };
  runtime.onMessage.addListener(receive);
  return {
    invoke: async (channel: string, input?: any) => {
      if (disposed) throw new Error('Autofill connection closed.');
      if (!chromiumAutofillRequests.has(channel)) throw new Error('Unsupported Autofill request.');
      const response = await runtime.sendMessage({type: 'kudium-autofill-request', channel, input}) as any;
      if (disposed) throw new Error('Autofill connection closed.');
      if (!response || response.type !== 'kudium-autofill-response') throw new Error('Invalid Autofill response.');
      if (response.error) throw new Error(typeof response.error === 'string' ? response.error : 'Autofill is unavailable.');
      return response.result;
    },
    on: (channel: string, callback: (...args: any[]) => void) => {
      if (disposed || !events.has(channel)) return;
      const entries = listeners.get(channel) || new Set(); entries.add(callback); listeners.set(channel, entries);
    },
    dispose: () => { disposed = true; listeners.clear(); runtime.onMessage.removeListener(receive); },
  };
}
