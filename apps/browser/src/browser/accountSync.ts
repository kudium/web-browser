import type { IApp } from '../types';
import type { Space } from '../utils/SpaceManager';

export type AccountSyncAction =
  | 'status'
  | 'connect'
  | 'cancel'
  | 'enable'
  | 'unlock'
  | 'reset-sync'
  | 'disconnect'
  | 'sync'
  | 'snapshot'
  | 'workspace-applied'
  | 'workspace-apply-failed'
  | 'network-restored'
  | 'restore'
  | 'delete-data'
  | 'apply-preferences'
  | 'sync-personal-data'
  | 'sync-notes'
  | 'restore-notes'
  | 'sync-passwords'
  | 'restore-passwords';
export interface RemoteWorkspace {
  recordId: string;
  deviceId: string;
  updatedAt: number;
  groups: number;
  tabs: number;
}
export interface AccountSyncStatus {
  phase:
    | 'off'
    | 'connecting'
    | 'key-required'
    | 'recovery-required'
    | 'ready'
    | 'syncing'
    | 'error';
  errorCode?: 'session-expired' | 'network' | 'server' | 'conflict' | 'workspace' | 'storage' | 'unknown';
  connected: boolean;
  email?: string;
  userCode?: string;
  recoveryKey?: string;
  lastSyncedAt?: number;
  message: string;
  remote: RemoteWorkspace[];
  noteDevices?: { recordId: string; deviceId: string }[];
  passwordDevices?: { recordId: string; deviceId: string }[];
}
export interface AccountSyncInput {
  syncToken?: string;
  authMode?: 'sign-in' | 'sign-up';
  recoveryKey?: string;
  savedRecoveryKey?: boolean;
  recordId?: string;
  apps?: IApp[];
  spaces?: Space[];
  currentUrls?: Record<string, string>;
}
export interface RestoredWorkspace {
  syncToken?: string;
  apps: IApp[];
  spaces: Space[];
}

/** Safe UI copy, never Electron IPC wrappers, website payloads or local paths. */
export function accountSyncErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (/Invalid sync label/.test(message)) return 'A tab or group name could not be synced. Your local data is safe. Retry sync.';
  if (/session expired|unauthorized|\b401\b/i.test(message)) return 'Your session expired. Sign in again to resume sync.';
  if (/network|fetch failed|failed to fetch|offline|timed out|timeout|did not respond/i.test(message)) return 'Could not reach Kudium. Check your connection and retry.';
  if (/secure local storage|storage recovery|EPERM|EACCES|ENOSPC/i.test(message)) return 'Secure storage is unavailable. Check storage recovery in Preferences, then retry.';
  if (/recovery key|decrypt/i.test(message)) return 'Could not unlock your backups. Check your recovery key and try again.';
  if (/unlock Personal Data|master password|authentication.*cancel|authentication.*unsuccessful/i.test(message)) return 'Unlock Personal Data to continue. Your local data is safe.';
  if (/workspace.*changed|sync.*paused|window changed/i.test(message)) return 'Sync changed while this action was running. Retry with the current account.';
  return 'Could not complete this action. Retry, or sign out and sign in again. Your local data is safe.';
}
