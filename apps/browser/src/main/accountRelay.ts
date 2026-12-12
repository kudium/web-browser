import type { MCPRelayAccountStatus } from '../browser/mcpRelay';
export interface AccountRelayDevice {
  relayUrl: string;
  deviceId: string;
  deviceToken: string;
}
const listeners = new Set<() => void>();
let lastStatus = '';
export function notifyAccountRelayChanged() {
  const value = JSON.stringify(accountRelayStatus());
  if (value === lastStatus) return;
  lastStatus = value;
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* Account listeners cannot break persistence. */
    }
  }
}
export function onAccountRelayChanged(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
let provider:
  | {
      create: () => Promise<AccountRelayDevice>;
      status: () => MCPRelayAccountStatus;
    }
  | undefined;
export function registerAccountRelay(
  create: () => Promise<AccountRelayDevice>,
  status: () => MCPRelayAccountStatus,
) {
  const current = { create, status };
  provider = current;
  notifyAccountRelayChanged();
  return () => {
    if (provider === current) {
      provider = undefined;
      notifyAccountRelayChanged();
    }
  };
}
export function accountRelayStatus(): MCPRelayAccountStatus {
  return (
    provider?.status() || {
      available: false,
      signedIn: false,
      reason:
        'Account connections are unavailable in this environment. Use a regular Kudium browser window.',
    }
  );
}
/** Account and device credentials stay in the main process. */
export function createAccountRelayDevice() {
  const status = accountRelayStatus();
  if (!status.available) throw new Error(status.reason);
  if (!status.signedIn)
    throw new Error(
      status.reason ||
        'Sign in to Kudium in Preferences → Sync, then connect the relay.',
    );
  return provider!.create();
}
