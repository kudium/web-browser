import fs from 'fs';
import { createHash, randomUUID } from 'crypto';
import type { AIActionApproval } from '../browser/aiActionApprovals';
import type { SynchronousSecureStorage } from './secureStorage';
import { atomicStorageWrite, readStorageFile } from './storageFiles';

interface ApprovalScope {
  clientId?: string;
  connectionGrant?: string;
  chatId?: string;
  privateContext: boolean;
  owner?: string;
  site?: string;
  review?: string;
  permission?: 'type' | 'interact';
}

interface Grant extends AIActionApproval, ApprovalScope {
  key: string;
}

type Invalidation =
  | 'all'
  | 'external'
  | 'private'
  | { chatId: string }
  | { clientId: string }
  | { connectionGrant: string };

// Only opaque revocation fingerprints are needed when the OS key is unavailable.
// They can remove authority, never confer it.
const fingerprint = (scope: Invalidation) =>
  createHash('sha256').update(JSON.stringify(scope)).digest('hex');

function revoked(grant: ApprovalScope, pending: Set<string>) {
  const scopes: Invalidation[] = [
    'all',
    grant.chatId ? { chatId: grant.chatId } : 'external',
  ];
  if (grant.privateContext) scopes.push('private');
  if (grant.clientId) scopes.push({ clientId: grant.clientId });
  if (grant.connectionGrant)
    scopes.push({ connectionGrant: grant.connectionGrant });
  return scopes.some((scope) => pending.has(fingerprint(scope)));
}

const valid = (entry: Grant) =>
  entry &&
  /^[a-f0-9]{64}$/.test(entry.key) &&
  typeof entry.id === 'string' &&
  typeof entry.title === 'string' &&
  typeof entry.detail === 'string' &&
  typeof entry.privateContext === 'boolean' &&
  (entry.owner === undefined || typeof entry.owner === 'string') &&
  (entry.site === undefined || typeof entry.site === 'string') &&
  (entry.review === undefined || typeof entry.review === 'string') &&
  (entry.permission === undefined ||
    entry.permission === 'interact' ||
    entry.permission === 'type') &&
  (entry.connectionGrant === undefined ||
    typeof entry.connectionGrant === 'string') &&
  (entry.clientId === undefined || typeof entry.clientId === 'string') &&
  (entry.chatId === undefined || typeof entry.chatId === 'string');

// Only explicit choices are stored. There is no second, session-local copy
// that could keep authorizing a revoked action.
export class AIActionApprovals {
  private grants?: Map<string, Grant>;
  private blocked = false;
  private reviews = new Set<{
    scope: ApprovalScope;
    cancelled: boolean;
    siteRevoked: boolean;
  }>();

  // Track only open prompts. A change elsewhere must not discard the user's
  // answer, and a late answer must never restore a revoked permission.
  beginReview(scope: ApprovalScope) {
    const review = { scope, cancelled: false, siteRevoked: false };
    this.reviews.add(review);
    return {
      assertCurrent: (siteWide = false) => {
        if (review.cancelled || (siteWide && review.siteRevoked))
          throw new Error(
            'Permissions changed during review. Request the action again.',
          );
      },
      dispose: () => {
        this.reviews.delete(review);
      },
    };
  }

  private get pendingFile() {
    return this.file + '.revoked';
  }

  private pending() {
    if (!fs.existsSync(this.pendingFile)) return new Set<string>();
    const data = JSON.parse(
      readStorageFile(this.pendingFile, 8 * 1024 * 1024).toString(),
    );
    if (
      !Array.isArray(data) ||
      !data.every(
        (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value),
      )
    )
      throw new Error('Invalid pending revocations.');
    return new Set<string>(data);
  }
  constructor(
    private file: string,
    private storage: SynchronousSecureStorage,
    private changed: () => void,
  ) {}

  available() {
    return (
      !this.blocked &&
      this.storage.isEncryptionAvailable() &&
      this.storage.getSelectedStorageBackend?.() !== 'basic_text' &&
      this.storage.isFileAvailable?.(this.file) !== false
    );
  }

  private read() {
    if (!this.available()) throw new Error('Secure storage is unavailable.');
    if (!this.grants) {
      const entries = fs.existsSync(this.file)
        ? JSON.parse(
            this.storage.decryptString(
              readStorageFile(this.file, 8 * 1024 * 1024),
            ),
          )
        : [];
      if (!Array.isArray(entries) || !entries.every(valid))
        throw new Error('Invalid saved actions.');
      const pending = this.pending();
      const next = new Map<string, Grant>();
      for (const entry of entries) {
        if (!pending.size || !revoked(entry, pending))
          next.set(entry.key, entry);
      }
      if (pending.size) {
        if (next.size !== entries.length) this.write(next);
        fs.rmSync(this.pendingFile, { force: true });
      }
      this.grants = next;
    }
    return this.grants;
  }

  covers(key: string) {
    try {
      return this.read().has(key);
    } catch {
      return false;
    }
  }

  list(): AIActionApproval[] {
    // Revoke all can remove the encrypted file without needing its key.
    if (this.grants?.size === 0 && !this.blocked) return [];
    return Array.from(this.read().values(), ({ id, title, detail }) => ({
      id,
      title,
      detail,
    })).reverse();
  }

  private write(next: Map<string, Grant>) {
    if (!next.size) fs.rmSync(this.file, { force: true });
    else {
      const bytes = this.storage.encryptString(
        JSON.stringify([...next.values()]),
      );
      if (bytes.length > 8 * 1024 * 1024)
        throw new Error('Too many remembered actions.');
      atomicStorageWrite(this.file, bytes);
    }
    this.grants = next;
    this.changed();
  }

  remember(grant: Omit<Grant, 'id'>) {
    const next = new Map(this.read());
    if (next.has(grant.key)) return;
    next.set(grant.key, { ...grant, id: randomUUID() });
    this.write(next);
  }

  revoke(id: string) {
    if (id === 'all') {
      for (const review of this.reviews) review.cancelled = true;
      this.write(new Map());
      fs.rmSync(this.pendingFile, { force: true });
      this.blocked = false;
      return undefined;
    }
    const next = new Map(this.read());
    const removed = [...next.values()].find((entry) => entry.id === id);
    if (!removed) throw new Error('This approval no longer exists.');
    next.delete(removed.key);
    this.write(next);
    for (const review of this.reviews) {
      const { scope } = review;
      if (!removed.review || removed.review === scope.review)
        review.cancelled = true;
      if (
        removed.site &&
        removed.site === scope.site &&
        removed.permission === scope.permission &&
        removed.owner === scope.owner &&
        removed.chatId === scope.chatId
      )
        review.siteRevoked = true;
    }
    return removed;
  }

  invalidate(scope: Invalidation) {
    const pending = new Set([fingerprint(scope)]);
    for (const review of this.reviews)
      if (revoked(review.scope, pending)) review.cancelled = true;
    if (!this.grants && !fs.existsSync(this.file)) return;
    try {
      const current = this.read();
      const next = new Map(
        [...current].filter(([, grant]) => !revoked(grant, pending)),
      );
      if (current.size !== next.size) this.write(next);
    } catch {
      this.grants = undefined;
      // Retry before any lookup, including on the next launch. Never discard
      // unrelated approvals just because secure storage is temporarily locked.
      try {
        const pending = this.pending();
        pending.add(fingerprint(scope));
        atomicStorageWrite(this.pendingFile, JSON.stringify([...pending]));
      } catch {
        this.blocked = true;
        // If even the revocation cannot be saved, quarantine the encrypted
        // file so the next launch cannot silently restore old permissions.
        try {
          fs.renameSync(this.file, this.file + '.' + randomUUID() + '.blocked');
        } catch {
          /* Keep access disabled while the filesystem is unavailable. */
        }
      }
      this.changed();
    }
  }
}
