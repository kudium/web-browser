import fs from 'fs';
import type { SynchronousSecureStorage } from './secureStorage';
import { AI_ACTIVITY_LOG_LIMIT, type AIActivityLogEntry } from '../browser/aiActivityLog';

const STATUSES = new Set(['running', 'completed', 'failed', 'cancelled']);
const KINDS = new Set(['tool', 'approval', 'scope', 'error', 'lifecycle', 'inference']);

/**
 * Keeps AI activity across restarts, encrypted with the OS key. Holds only
 * metadata (never debug captures), keeps the newest entries within the
 * retention window and is not used in private windows.
 */
export class AIActivityLogFile {
  private timer?: ReturnType<typeof setTimeout>;

  // Parameter properties initialize the store dependencies.
  // eslint-disable-next-line no-useless-constructor, no-empty-function
  constructor(
    private filename: string,
    private storage: SynchronousSecureStorage,
    private retentionDays: () => number,
  ) {}

  private available() {
    return (
      this.storage.isEncryptionAvailable() &&
      this.storage.getSelectedStorageBackend?.() !== 'basic_text' &&
      this.storage.isFileAvailable?.(this.filename) !== false
    );
  }

  private cutoff() {
    const days = Math.max(1, Math.min(365, Math.floor(this.retentionDays() || 30)));
    return Date.now() - days * 24 * 60 * 60 * 1000;
  }

  load(): AIActivityLogEntry[] {
    try {
      if (!this.available() || !fs.existsSync(this.filename)) return [];
      if (fs.statSync(this.filename).size > 8 * 1024 * 1024) throw new Error('Too large');
      const value = JSON.parse(this.storage.decryptString(fs.readFileSync(this.filename)));
      if (!Array.isArray(value)) throw new Error('Invalid log');
      const cutoff = this.cutoff();
      return value
        .filter((entry): entry is AIActivityLogEntry =>
          !!entry && typeof entry === 'object' &&
          Number.isSafeInteger(entry.id) && entry.id > 0 &&
          Number.isFinite(entry.time) && entry.time >= cutoff &&
          typeof entry.summary === 'string' && entry.summary.length <= 500 &&
          STATUSES.has(entry.status) && KINDS.has(entry.kind))
        // An action that was running when the browser quit did not finish here.
        .map(({ debug: _debug, ...entry }) => (entry.status === 'running' ? { ...entry, status: 'cancelled' as const } : entry))
        .sort((a, b) => a.id - b.id)
        .slice(-AI_ACTIVITY_LOG_LIMIT);
    } catch {
      fs.rmSync(this.filename, { force: true });
      return [];
    }
  }

  /** Coalesces writes; activity arrives in bursts while the AI works. */
  schedule(read: () => AIActivityLogEntry[]) {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.save(read());
    }, 1500);
    this.timer.unref?.();
  }

  flush(read: () => AIActivityLogEntry[]) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.save(read());
  }

  save(entries: AIActivityLogEntry[]) {
    const cutoff = this.cutoff();
    const kept = entries.filter((entry) => entry.time >= cutoff).map(({ debug: _debug, ...entry }) => entry);
    if (!kept.length || !this.available()) {
      fs.rmSync(this.filename, { force: true });
      return;
    }
    const temporary = `${this.filename}.tmp`;
    try {
      fs.writeFileSync(temporary, this.storage.encryptString(JSON.stringify(kept)), { mode: 0o600 });
      fs.renameSync(temporary, this.filename);
    } catch {
      /* Activity stays in memory when the disk is unavailable. */
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }
}
