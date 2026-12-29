import { duplicatePairs, mergeDuplicateRecords } from './duplicates';
import { autofillIdentity } from './autofillIdentity';
import { compareScopedAutofill, deduplicateAutofill } from '../../browser/autofillPriority';
import { personalDataWebsiteOrigin } from '../../browser/personalDataWebsite';
import { todosChanged } from '../todoEvents';
import { validateTodo } from '../../browser/todos';
import { autofillMetadata, AutofillMetadataCache } from './autofillMetadata';
import { Worker } from 'worker_threads';
import {
  autoLoginMetadata,
  legacyAutoLoginMetadata,
  AutoLoginMetadataCache,
  type AutoLoginMetadata,
} from './autoLoginMetadata';
import { preferredLoginURL } from './loginRoute';
import { personalDataMatching } from '../../browser/personalDataMatching';
import fs from 'fs';
import path from 'path';
import {
  randomBytes,
  createHash,
  randomUUID,
  scryptSync,
  createCipheriv,
  createDecipheriv,
} from 'crypto';
import {
  isProtectedField,
  inferredFieldAliases,
} from '../../browser/passwordManager';
import {
  summaryOf,
  summaryFieldNames,
  effectiveRecords,
  difference,
  safeRecord,
  searchRecords,
} from './records';
import type { OrdinaryNotesStorage } from './ordinaryNotes';
import { normalizeNote, validateSyncedNotes } from '../../browser/notes';
import type {
  VaultItem,
  VaultStatus,
  DataOverride,
} from '../../browser/passwordManager';

import { validateSyncedLogins } from '../sync/passwords';
import type { HookNotificationGrant } from '../../browser/siteDeveloper';

interface Data {
  version?: 2;
  unifiedAccess?: true;
  overrides?: DataOverride[];
  enabled: boolean;
  autofill: boolean;
  ai: boolean;
  items: VaultItem[];
  hookNotifications?: HookNotificationGrant[];
}
type Summary = Pick<VaultStatus, 'items' | 'enabled' | 'autofill' | 'ai'> & {
  autoLogin?: AutoLoginMetadata;
  fillMetadata?: ReturnType<typeof autofillMetadata>;
};
export interface SummaryProtection {
  seal(value: Summary): Summary | { osEncrypted: string };
  open(value: Summary | { osEncrypted: string }): Summary;
}
interface Envelope {
  version: 1 | 2;
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
  summary?: Summary | { osEncrypted: string };
}
export function secureOrigin(value: string) {
  return personalDataWebsiteOrigin(value);
}
/** Independent encrypted store. No renderer, Electron, or AI dependencies. */
export class PasswordVault {
  private changeListeners = new Set<() => void>();

  onChange(listener: () => void) {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  private changed() {
    this.changeListeners.forEach((listener) => {
      try {
        listener();
      } catch {
        /* Permission observers cannot interrupt a committed write. */
      }
    });
  }

  private fillIndex?: AutofillMetadataCache;
  autofillAvailability(origin: string, scope?: string, available?: (scope: string) => boolean) {
    if (
      this.cachedSummary &&
      (!this.cachedSummary.enabled || !this.cachedSummary.autofill)
    )
      return [];
    return this.fillIndex?.availability(secureOrigin(origin), scope, available);
  }

  private cachedSummary?: Summary;
  private summaryLoaded = false;
  private storeInitialized = false;

  expireLock() {
    const expired = !!this.data && this.now() >= this.expires;
    if (expired) this.lock();
    return expired;
  }

  private menuGeneration = 0;
  private menuIndex?: AutoLoginMetadataCache;
  private menuSettings = {
    initialized: false,
    enabled: false,
    autofill: false,
    complete: false,
  };
  private preparingMenu?: Promise<void>;

  private cacheMenu(summary: Summary, initialized = true) {
    this.fillIndex = summary.fillMetadata
      ? new AutofillMetadataCache(summary.fillMetadata)
      : undefined;
    this.cachedSummary = summary;
    this.summaryLoaded = true;
    this.storeInitialized = initialized;
    this.menuIndex = new AutoLoginMetadataCache(
      summary.autoLogin || legacyAutoLoginMetadata(summary.items),
    );
    this.menuSettings = {
      initialized,
      enabled: summary.enabled,
      autofill: summary.autofill,
      complete: !!summary.autoLogin,
    };
  }

  /** Cold metadata loading happens off the main thread, never during a context menu. */
  prepareAutoLoginMetadata(): Promise<void> {
    if (this.menuIndex) return Promise.resolve();
    if (this.preparingMenu) return this.preparingMenu;
    const generation = this.menuGeneration;
    this.preparingMenu = new Promise<void>((resolve) => {
      const worker = new Worker(
        `
        const {parentPort,workerData}=require('worker_threads');
        const fs=require('fs');
        try {
          if (!fs.existsSync(workerData)) parentPort.postMessage(null);
          else if (fs.statSync(workerData).size <= 128*1024*1024)
            parentPort.postMessage(JSON.parse(fs.readFileSync(workerData,'utf8')).summary || null);
          else parentPort.postMessage(null);
        } catch { parentPort.postMessage(null); }
      `,
        { eval: true, workerData: this.file },
      );
      const timer = setTimeout(() => {
        void worker.terminate();
        resolve();
      }, 5000);
      worker.once(
        'message',
        (value: Summary | { osEncrypted: string } | null) => {
          clearTimeout(timer);
          if (generation === this.menuGeneration && value) {
            try {
              this.cacheMenu(
                this.summaryProtection
                  ? this.summaryProtection.open(value)
                  : (value as Summary),
              );
            } catch {
              /* No metadata means no account hint. */
            }
          }
          resolve();
        },
      );
      worker.once('error', () => {
        clearTimeout(timer);
        resolve();
      });
      worker.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    })
      .catch(() => {
        /* Startup metadata is optional; clicks still validate the vault. */
      })
      .finally(() => {
        this.preparingMenu = undefined;
      });
    return this.preparingMenu;
  }

  /** In-memory metadata only. This method never unlocks or reads files. */
  autoLoginMenuState(origin: string, scope?: string) {
    return {
      ...this.menuSettings,
      accounts: this.menuIndex?.accounts(origin, scope) || [],
    };
  }

  private key?: Buffer;

  private data?: Data;

  private salt?: Buffer;

  private expires = 0;

  private failures = 0;

  private retryAt = 0;

  private file: string;

  private now: () => number;

  constructor(
    file: string,
    now?: () => number,
    private summaryProtection?: SummaryProtection,
    private assertScopeWritable: (scope?: string) => void = () => {},
    private assertStoreWritable: () => void = () => {},
    private ordinaryNotes?: OrdinaryNotesStorage,
  ) {
    this.file = file;
    this.now = now || Date.now;
  }

  lock() {
    this.key?.fill(0);
    this.key = undefined;
    this.data = undefined;
    this.salt = undefined;
    this.expires = 0;
  }

  private requireData() {
    if (this.now() >= this.expires) this.lock();
    if (!this.data || !this.key)
      throw new Error('Unlock Kudium Browser Personal Data first.');
    return this.data;
  }

  retainUntilLock() {
    this.requireData();
    this.expires = Infinity;
  }

  status(scope?: string, allScopes = false): VaultStatus {
    if (this.now() >= this.expires) this.lock();
    if (!this.summaryLoaded) {
      this.storeInitialized = fs.existsSync(this.file);
      if (this.storeInitialized) {
        try {
          if (fs.statSync(this.file).size > 128 * 1024 * 1024)
            throw new Error();
          const saved = JSON.parse(fs.readFileSync(this.file, 'utf8')).summary;
          this.cachedSummary = this.summaryProtection
            ? this.summaryProtection.open(saved)
            : saved;
        } catch {
          this.cachedSummary = undefined;
        }
      }
      this.summaryLoaded = true;
    }
    const summary = this.cachedSummary;
    const fieldMetadata = new Map((summary?.fillMetadata?.records || []).map(record => [record.id, record]));
    const items = this.data
      ? (allScopes
          ? this.data.items
          : effectiveRecords(this.data.items, this.data.overrides || [], scope)
        ).map(summaryOf)
      : (Array.isArray(summary?.items) ? summary.items : [])
          .filter((item) => allScopes || !item.scope || item.scope === scope)
          .map((item) => ({
            id: String(item.id).slice(0, 100),
            title: String(item.title).slice(0, 120),
            origin: String(item.origin).slice(0, 4096),
            username: String(item.username).slice(0, 1000),
            kind: ([
              'login',
              'profile',
              'payment',
              'knowledge',
              'note',
            ].includes(item.kind)
              ? item.kind
              : 'profile') as VaultItem['kind'],
            allowAI: item.allowAI === true,
            dedupeKey: (() => {
              const override = !allScopes && scope && !item.scope
                ? summary?.fillMetadata?.overrides.find(entry => entry.scope === scope && entry.id === item.id)
                : undefined;
              const key = override ? override.record?.dedupeKey : item.dedupeKey;
              return typeof key === 'string' && /^[a-f0-9]{64}$/.test(key) ? key : undefined;
            })(),
            fieldCount: item.fieldCount || 0,
            fieldNames: (Array.isArray(item.fieldNames) ? item.fieldNames : summaryFieldNames({
              kind: item.kind,
              username: item.username,
              fields: fieldMetadata.get(item.id)?.scope === item.scope ? fieldMetadata.get(item.id)!.fields : [],
              hasPassword: fieldMetadata.get(item.id)?.scope === item.scope && fieldMetadata.get(item.id)?.canFillLogin,
            })).filter((name): name is string => typeof name === 'string' && !!name.trim()).slice(0, 50).map(name => name.trim().slice(0, 120)),
            scope: item.scope,
            inherited: !!scope && !item.scope,
          }));
    return {
      initialized: this.storeInitialized,
      metadataReady: !!this.data || !!summary || !this.storeInitialized,
      locked: !this.data,
      enabled: this.data?.enabled ?? summary?.enabled === true,
      autofill: this.data?.autofill ?? summary?.autofill === true,
      ai: this.data?.ai ?? summary?.ai === true,
      items: [
        ...items,
        ...this.publicNoteSummaries(allScopes ? undefined : scope, allScopes),
      ],
      hidden:
        this.data && scope
          ? (this.data.overrides || [])
              .filter((entry) => entry.scope === scope && entry.hidden)
              .flatMap((entry) =>
                this.data!.items.filter(
                  (item) => item.id === entry.recordId,
                ).map(summaryOf),
              )
          : [],
    };
  }

  unlock(password: string, create = false) {
    if (typeof password !== 'string' || password.length > 1024)
      throw new Error('Invalid master password.');
    if (this.now() < this.retryAt)
      throw new Error('Wait before trying to unlock again.');
    this.lock();
    if (create) {
      if (fs.existsSync(this.file)) throw new Error('A vault already exists.');
      if (password.length < 12)
        throw new Error('Use a master password of at least 12 characters.');
      this.salt = randomBytes(32);
      this.key = scryptSync(password, this.salt, 32, {
        N: 32768,
        r: 8,
        p: 1,
        maxmem: 64 * 1024 * 1024,
      });
      this.data = {
        version: 2,
        overrides: [],
        enabled: true,
        autofill: true,
        ai: true,
        unifiedAccess: true,
        items: [],
      };
      this.expires = this.now() + 5 * 60 * 1000;
      try {
        this.persist();
      } catch {
        this.lock();
        throw new Error('Unable to save encrypted vault.');
      }
      return;
    }
    try {
      if (fs.statSync(this.file).size > 128 * 1024 * 1024) throw new Error();
      const saved: Envelope = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (![1, 2].includes(saved.version)) throw new Error();
      const salt = Buffer.from(saved.salt, 'base64');
      if (salt.length !== 32) throw new Error();
      const key = scryptSync(password, salt, 32, {
        N: 32768,
        r: 8,
        p: 1,
        maxmem: 64 * 1024 * 1024,
      });
      try {
        const decipher = createDecipheriv(
          'aes-256-gcm',
          key,
          Buffer.from(saved.iv, 'base64'),
        );
        decipher.setAuthTag(Buffer.from(saved.tag, 'base64'));
        const plain = Buffer.concat([
          decipher.update(Buffer.from(saved.ciphertext, 'base64')),
          decipher.final(),
        ]);
        try {
          this.data = JSON.parse(plain.toString('utf8'));
        } finally {
          plain.fill(0);
        }
        this.key = key;
        this.salt = salt;
      } catch (error) {
        key.fill(0);
        throw error;
      }
      this.expires = this.now() + 5 * 60 * 1000;
      this.failures = 0;
      if (!this.data?.unifiedAccess) {
        this.data!.items = this.data!.items.map((item) => ({
          ...item,
          allowAI: item.allowAI === true,
        }));
        this.data!.overrides = (this.data!.overrides || []).map((entry) => ({
          ...entry,
          patch: {
            ...entry.patch,
            ...(entry.patch.allowAI === undefined
              ? {}
              : { allowAI: entry.patch.allowAI === true }),
          },
        }));
        this.data!.unifiedAccess = true;
        if (this.data!.version === 2) this.persist();
      }
      if (this.data?.version !== 2) {
        const backup = `${this.file}.v1-backup`;
        if (!fs.existsSync(backup))
          fs.copyFileSync(this.file, backup, fs.constants.COPYFILE_EXCL);
        fs.chmodSync(backup, 0o600);
        this.data!.version = 2;
        this.data!.overrides = [];
        this.data!.items = this.data!.items.map((item) => ({
          ...item,
          version: 2,
        }));
        this.persist();
      }
      // Upgrade legacy metadata only after a normal authenticated unlock.
      let hasIdentities = false;
      try {
        const metadata = saved.summary && this.summaryProtection
          ? this.summaryProtection.open(saved.summary)
          : saved.summary as Summary | undefined;
        hasIdentities = metadata?.fillMetadata?.identityVersion === 1;
      } catch { /* Rebuild missing or unreadable metadata from authenticated data. */ }
      if (!hasIdentities) this.persist();
      this.menuGeneration++;
      this.cacheMenu({
        items: this.data!.items.map(this.autofillSummary),
        enabled: this.data!.enabled,
        autofill: this.data!.autofill,
        ai: this.data!.ai,
        fillMetadata: autofillMetadata(
          this.data!.items,
          this.data!.overrides || [],
          item => autofillIdentity(item, this.key!),
        ),
        autoLogin: autoLoginMetadata(
          this.data!.items,
          this.data!.overrides || [],
        ),
      });
    } catch {
      this.lock();
      this.failures += 1;
      this.retryAt =
        this.now() + Math.min(30000, 1000 * 2 ** Math.min(this.failures, 5));
      throw new Error('Unable to unlock vault. Check your master password.');
    }
  }

  private persist() {
    this.assertStoreWritable();
    const data = this.requireData();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key!, iv);
    const plain = Buffer.from(JSON.stringify(data));
    if (plain.length > 90 * 1024 * 1024) {
      plain.fill(0);
      throw new Error(
        'Personal Data storage is full. Remove unused documents.',
      );
    }
    let ciphertext: Buffer;
    try {
      ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
    } finally {
      plain.fill(0);
    }
    const envelope: Envelope = {
      version: 2,
      salt: this.salt!.toString('base64'),
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      summary: {
        items: data.items.map(this.autofillSummary),
        autoLogin: autoLoginMetadata(data.items, data.overrides || []),
        fillMetadata: autofillMetadata(data.items, data.overrides || [], item => autofillIdentity(item, this.key!)),
        enabled: data.enabled,
        autofill: data.autofill,
        ai: data.ai,
      },
    };
    const menuSummary = envelope.summary as Summary;
    if (envelope.summary && this.summaryProtection)
      envelope.summary = this.summaryProtection.seal(
        envelope.summary as Summary,
      );
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify(envelope), {
        mode: 0o600,
        flag: 'wx',
      });
      fs.renameSync(temporary, this.file);
      this.menuGeneration++;
      this.cacheMenu(menuSummary);
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
  }

  settings(enabled: boolean, autofill: boolean, ai: boolean) {
    const data = this.requireData();
    const previous = { ...data };
    Object.assign(data, {
      enabled: enabled === true,
      autofill: autofill === true,
      ai: ai === true,
    });
    try {
      this.persist();
    } catch (error) {
      this.data = previous;
      throw error;
    }
    this.changed();
  }

  save(input: VaultItem, scope?: string, placement?: { sourceScope?: string }) {
    this.assertScopeWritable(scope);
    if (placement) this.assertScopeWritable(placement.sourceScope);
    if (input?.kind === 'note' && this.ordinaryNotes) {
      const note = normalizeNote(
        { ...input, id: input.id || randomUUID() },
        scope,
      );
      const existing = this.status(undefined, true).items.find(
        (item) => item.id === note.id,
      );
      if (existing?.scope && existing.scope !== scope)
        throw new Error('Record outside this group.');
      if (!note.sensitive) {
        const privateCopy = existing && !this.isOrdinaryNote(note.id);
        if (privateCopy) this.requireData();
        if (this.ordinaryNotes.upsert) this.ordinaryNotes.upsert(note);
        else
          this.ordinaryNotes.save([
            ...this.ordinaryNotes.load().filter((item) => item.id !== note.id),
            note,
          ]);
        if (privateCopy)
          this.mutate(() => {
            this.requireData().items = this.requireData().items.filter(
              (item) => item.id !== note.id,
            );
          });
        this.changed();
        if (note.todo || existing?.noteType === 'todo') todosChanged();
        return note.id;
      }
    }
    const data = this.requireData();
    const bounded = (value: unknown, limit: number) => {
      if (typeof value !== 'string' || value.length > limit)
        throw new Error('Invalid field value.');
      return value;
    };
    if (
      !input ||
      !['login', 'profile', 'payment', 'knowledge', 'note'].includes(
        input.kind,
      ) ||
      !Array.isArray(input.fields) ||
      input.fields.length > 30 ||
      (data.items.length >= 1000 &&
        !data.items.some((item) => item.id === input.id))
    )
      throw new Error('Invalid vault item.');
    const item: VaultItem = {
      id: bounded(input.id, 100) || randomUUID(),
      title: bounded(input.title, 120),
      origin: input.origin ? secureOrigin(input.origin) : '',
      loginURL: input.loginURL
        ? preferredLoginURL(bounded(input.loginURL, 4096), input.origin)
        : undefined,
      version: 2,
      sensitive: input.sensitive === true,
      asRead: input.asRead !== false,
      scope,
      notes: bounded(input.notes || '', 100000),
      ...(input.todo === undefined ? {} : { todo: validateTodo(input.todo) }),
      source: input.source
        ? {
            label: bounded(input.source.label, 200),
            url: input.source.url ? bounded(input.source.url, 4096) : undefined,
            capturedAt: bounded(input.source.capturedAt, 100),
          }
        : undefined,
      document: input.document
        ? {
            name: bounded(input.document.name, 200),
            mime: bounded(input.document.mime, 100),
            content: bounded(input.document.content, 28 * 1024 * 1024),
            text: bounded(input.document.text, 2000000),
          }
        : undefined,
      kind: input.kind,
      username: bounded(input.username, 1000),
      password: bounded(input.password, 4096),
      allowAI: input.allowAI === true,
      fields: input.fields.map((field) => ({
        name: bounded(field.name, 120),
        value: bounded(field.value, 4096),
        secret: isProtectedField(field) || input.kind === 'payment',
        aliases: Array.from(
          new Set([
            ...(field.aliases || [])
              .slice(0, 10)
              .map((alias) => bounded(alias, 120)),
            ...((field.aliases || []).some((alias) =>
              personalDataMatching.types.some((type) => type.value === alias),
            )
              ? []
              : inferredFieldAliases(field.name)),
          ]),
        ),
      })),
    };
    if (
      !item.title.trim() ||
      item.fields.some((field) => !field.name.trim()) ||
      new Set(item.fields.map((field) => field.name)).size !==
        item.fields.length
    )
      throw new Error('Provide a title and unique field names.');
    const base = data.items.find((existing) => existing.id === item.id);
    if (
      base?.scope &&
      base.scope !== (placement ? placement.sourceScope : scope)
    )
      throw new Error('Record outside this group.');
    const moving =
      !!base &&
      !!placement &&
      (base.scope !== undefined || placement.sourceScope === undefined) &&
      base.scope !== scope;
    if (base && scope && !base.scope && !moving) {
      this.mutate(() => {
        data.overrides = [
          ...(data.overrides || []).filter(
            (entry) => !(entry.scope === scope && entry.recordId === base.id),
          ),
          difference(base, item, scope),
        ];
      });
    } else {
      this.mutate(() => {
        if (moving)
          data.overrides = (data.overrides || []).filter(
            (entry) => entry.recordId !== item.id,
          );
        data.items = [
          ...data.items.filter((existing) => existing.id !== item.id),
          item,
        ];
      });
    }
    if (item.kind === 'note' && item.sensitive && this.ordinaryNotes) {
      if (this.ordinaryNotes.remove) this.ordinaryNotes.remove(item.id);
      else
        this.ordinaryNotes.save(
          this.ordinaryNotes.load().filter((note) => note.id !== item.id),
        );
    }
    if (item.todo) todosChanged();
    return item.id;
  }

  /** AI updates are partial and cannot erase or replace protected fields. */
  saveMemory(
    input: Partial<VaultItem>,
    scope?: string,
    source?: VaultItem['source'],
  ) {
    this.checkAccess(true);
    if (
      !input ||
      !['profile', 'knowledge'].includes(String(input.kind)) ||
      !Array.isArray(input.fields)
    )
      throw new Error('Only basic facts and knowledge can be saved by AI.');
    const base = input.id
      ? this.records(scope).find(
          (item) =>
            item.id === input.id &&
            item.allowAI &&
            ['profile', 'knowledge'].includes(item.kind),
        )
      : undefined;
    if (input.id && !base)
      throw new Error('Record unavailable or AI access disabled.');
    if (
      input.fields.some(
        (field) =>
          !field ||
          typeof field.name !== 'string' ||
          /password|passwd|token|otp|cvc|cvv|cc-|card|security.?code/i.test(
            [field.name, ...(field.aliases || [])].join(' '),
          ) ||
          base?.fields.some(
            (entry) => entry.name === field.name && isProtectedField(entry),
          ),
      )
    )
      throw new Error('Protected fields must be edited in Personal Data.');
    const fields = [...(base?.fields || [])];
    input.fields.forEach((field) => {
      const index = fields.findIndex((entry) => entry.name === field.name);
      if (index < 0) fields.push(field);
      else fields[index] = field;
    });
    return this.save(
      {
        ...(base || {}),
        id: input.id || '',
        title: input.title || base?.title || '',
        kind: input.kind!,
        origin: base?.origin || '',
        username: base?.username || '',
        password: base?.password || '',
        fields,
        notes: input.notes ?? base?.notes ?? '',
        allowAI: base?.allowAI === true,
        source: source || base?.source,
      },
      scope,
    );
  }

  private mutate(change: () => void) {
    const previous = JSON.parse(JSON.stringify(this.requireData())) as Data;
    try {
      change();
      this.persist();
    } catch (error) {
      this.data = previous;
      throw error;
    }
    this.changed();
  }

  duplicateReview(scope?: string) {
    this.assertScopeWritable(scope);
    const data = this.requireData();
    const referenced = new Set([...(data.overrides || []).map(entry => entry.recordId),
      ...(data.hookNotifications || []).map(entry => entry.recordId)]);
    return duplicatePairs(data.items.filter(item => item.scope === scope && !referenced.has(item.id)));
  }

  mergeDuplicate(keepId: string, removeId: string, snapshot: string, scope?: string) {
    this.assertScopeWritable(scope);
    const data = this.requireData();
    const keep = data.items.find(item => item.id === keepId && item.scope === scope);
    const remove = data.items.find(item => item.id === removeId && item.scope === scope);
    if (!keep || !remove || JSON.stringify([this.edit(keepId, scope), this.edit(removeId, scope)]) !== snapshot ||
      !this.duplicateReview(scope).some(pair => [pair.left, pair.right].includes(keepId) && [pair.left, pair.right].includes(removeId)))
      throw new Error('Saved data changed. Review duplicates again.');
    const merged = mergeDuplicateRecords(keep, remove);
    this.mutate(() => { data.items = data.items.filter(item => keepId === removeId || item.id !== removeId)
      .map(item => item.id === keepId ? merged : item); });
  }

  /** Raw saved records, including group-local information, without inherited duplicates. */
  personalSyncRecords() {
    const data = this.requireData();
    const items = data.items.filter((item) => item.kind !== 'note');
    const scopes = [
      ...new Set((data.overrides || []).map((override) => override.scope)),
    ];
    return [
      ...items,
      ...scopes.flatMap((scope) =>
        effectiveRecords(items, data.overrides || [], scope)
          .filter((item) => item.overridden && !item.scope)
          .map((item) => ({
            ...item,
            scope,
            id: createHash('sha256')
              .update(JSON.stringify([item.id, scope]))
              .digest('hex'),
          })),
      ),
    ];
  }

  records(scope?: string) {
    return [
      ...this.publicNoteSummaries(scope).map((note) => ({
        ...note,
        password: '',
        fields: [],
        notes: '',
      })),
      ...effectiveRecords(
        this.requireData().items,
        this.requireData().overrides || [],
        scope,
      ),
    ];
  }

  private autofillSummary = (item: VaultItem) => ({
    ...summaryOf(item),
    dedupeKey: autofillIdentity(item, this.key!),
  });

  /** Call after ranking and eligibility checks, before redacting or limiting display. */
  deduplicateAutofill(items: VaultItem[]) {
    return deduplicateAutofill(items, item => autofillIdentity(item, this.key!));
  }

  /** Explicit Autofill may reuse other unlocked groups, preserving current overrides. */
  autofillRecords(scope: string | undefined, available: (scope: string) => boolean) {
    const current = this.records(scope).filter(item => !item.scope || available(item.scope));
    const other = this.requireData().items.filter(item => item.scope && item.scope !== scope && available(item.scope));
    return [...current, ...other].sort((a, b) =>
      compareScopedAutofill(a, b, { scope }));
  }

  autofillStatus(scope: string | undefined, available: (scope: string) => boolean) {
    const state = this.status(scope);
    const hidden = new Set(this.cachedSummary?.fillMetadata?.overrides.filter(entry => entry.scope === scope && !entry.record).map(entry => entry.id));
    const items = this.data ? this.autofillRecords(scope, available).map(this.autofillSummary) : [
      ...state.items.filter(item => !hidden.has(item.id) && (!item.scope || available(item.scope))),
      ...this.status(undefined, true).items.filter(item => item.scope && item.scope !== scope && available(item.scope)),
    ];
    return {...state, items: items.sort((a, b) =>
      compareScopedAutofill(a, b, { scope }))};
  }

  importSyncedLogins(value: unknown) {
    const items = validateSyncedLogins(value);
    const data = this.requireData();
    const existing = new Set(
      data.items
        .filter((item) => !item.scope && item.kind === 'login')
        .map((item) =>
          JSON.stringify([item.origin, item.username, item.password]),
        ),
    );
    const added = items.filter((item) => {
      const key = JSON.stringify([item.origin, item.username, item.password]);
      if (existing.has(key)) return false;
      existing.add(key);
      return true;
    });
    if (data.items.length + added.length > 1000)
      throw new Error(
        'Your vault is full. Remove unused items before importing.',
      );
    this.mutate(() => {
      data.items.push(
        ...added.map((item) => ({
          ...item,
          id: randomUUID(),
          kind: 'login' as const,
          fields: [],
          allowAI: false,
        })),
      );
    });
    return added.length;
  }

  hookNotifications(scope?: string, origin?: string) {
    this.checkAccess(true);
    return (this.requireData().hookNotifications || [])
      .filter(
        (grant) =>
          grant.scope === scope && (!origin || grant.origin === origin),
      )
      .map((grant) => ({ ...grant }));
  }

  saveHookNotification(grant: HookNotificationGrant) {
    this.checkAccess(true);
    this.mutate(() => {
      const data = this.requireData();
      const previous = (data.hookNotifications || []).filter(
        (item) =>
          item.id !== grant.id &&
          !(
            item.groupId === grant.groupId &&
            item.origin === grant.origin &&
            item.key === grant.key
          ),
      );
      if (previous.length >= 100)
        throw new Error('Remove an unused notification permission first.');
      data.hookNotifications = [...previous, { ...grant }];
    });
  }

  revokeHookNotification(id: string, groupId: string, scope?: string) {
    this.mutate(() => {
      const data = this.requireData();
      data.hookNotifications = (data.hookNotifications || []).filter(
        (grant) =>
          !(
            grant.id === id &&
            grant.groupId === groupId &&
            grant.scope === scope
          ),
      );
    });
  }

  hide(id: string, scope: string) {
    this.assertScopeWritable(scope);
    const data = this.requireData();
    if (!data.items.some((item) => item.id === id && !item.scope))
      throw new Error('Only inherited records can be hidden.');
    this.mutate(() => {
      data.overrides = [
        ...(data.overrides || []).filter(
          (entry) => !(entry.scope === scope && entry.recordId === id),
        ),
        { scope, recordId: id, hidden: true, patch: {} },
      ];
    });
  }

  reset(id: string, scope: string) {
    this.assertScopeWritable(scope);
    const data = this.requireData();
    this.mutate(() => {
      data.overrides = (data.overrides || []).filter(
        (entry) => !(entry.scope === scope && entry.recordId === id),
      );
    });
  }

  removeScope(scope: string, disposition: 'delete' | 'move') {
    this.removeOrdinaryNoteScope(scope, disposition);
    if (!this.status().initialized) return;
    const data = this.requireData();
    this.mutate(() => {
      data.hookNotifications = (data.hookNotifications || []).filter(
        (grant) => grant.scope !== scope,
      );
      data.items = data.items.flatMap((item) => {
        if (item.scope !== scope) return [item];
        if (disposition === 'move') return [{ ...item, scope: undefined }];
        return [];
      });
      // Materialize customized inherited records only when the user elects to keep local data.
      if (disposition === 'move')
        effectiveRecords(data.items, data.overrides || [], scope)
          .filter((item) => item.overridden)
          .forEach((item) => {
            data.items.push({
              ...item,
              id: randomUUID(),
              scope: undefined,
              inherited: undefined,
              overridden: undefined,
              title: `${item.title} (from group)`,
            });
          });
      data.overrides = (data.overrides || []).filter(
        (entry) => entry.scope !== scope,
      );
    });
  }

  importNotes(value: unknown) {
    const notes = validateSyncedNotes(value);
    if (this.ordinaryNotes) {
      const summaries = this.noteSummaries();
      const signatures = new Set(
        summaries.map((note) => {
          if (!this.isOrdinaryNote(note.id) && this.status().locked)
            return note.id;
          const item = this.edit(note.id, note.scope);
          return JSON.stringify([
            item.title,
            item.notes || '',
            item.todo || null,
            item.scope || '',
          ]);
        }),
      );
      const incoming = notes
        .filter((note) => {
          const signature = JSON.stringify([
            note.title,
            note.notes,
            note.todo || null,
            note.scope || '',
          ]);
          if (signatures.has(signature)) return false;
          signatures.add(signature);
          return true;
        })
        .map((note) =>
          normalizeNote(
            {
              ...note,
              id: randomUUID(),
              kind: 'note',
              origin: '',
              username: '',
              password: '',
              fields: [],
              allowAI: false,
            },
            note.scope,
          ),
        );
      incoming.forEach((note) => this.assertScopeWritable(note.scope));
      const privateNotes = incoming.filter((note) => note.sensitive);
      if (privateNotes.length) {
        const data = this.requireData();
        if (data.items.length + privateNotes.length > 1000)
          throw new Error('Personal Data is full.');
        this.mutate(() => {
          data.items.push(...privateNotes);
        });
      }
      const ordinary = incoming.filter((note) => !note.sensitive);
      if (ordinary.length)
        this.ordinaryNotes.save([...this.ordinaryNotes.load(), ...ordinary]);
      this.changed();
      if (incoming.some(note => note.todo)) todosChanged();
      return incoming.length;
    }
    const data = this.requireData();
    const existing = new Set(
      data.items
        .filter((item) => item.kind === 'note')
        .map((item) =>
          JSON.stringify([item.title, item.notes || '', item.scope || '']),
        ),
    );
    const incoming: VaultItem[] = [];
    notes.forEach((note) => {
      const signature = JSON.stringify([
        note.title,
        note.notes,
        note.scope || '',
      ]);
      if (existing.has(signature)) return;
      this.assertScopeWritable(note.scope);
      incoming.push({
        ...note,
        id: randomUUID(),
        version: 2,
        kind: 'note',
        origin: '',
        username: '',
        password: '',
        fields: [],
        allowAI: false,
      });
      existing.add(signature);
    });
    if (data.items.length + incoming.length > 1000)
      throw new Error(
        'Personal Data is full. Remove unused records before restoring notes.',
      );
    if (incoming.length)
      this.mutate(() => {
        data.items.push(...incoming);
      });
    return incoming.length;
  }

  removeOrdinaryNoteScope(scope: string, disposition: 'delete' | 'move') {
    if (!this.ordinaryNotes) return;
    const notes = this.ordinaryNotes.load();
    if (!notes.some((note) => note.scope === scope)) return;
    this.ordinaryNotes.save(
      notes.flatMap((note) => {
        if (note.scope !== scope) return [note];
        return disposition === 'move' ? [{ ...note, scope: undefined }] : [];
      }),
    );
    this.changed();
    if (notes.some(note => note.scope === scope && note.todo)) todosChanged();
  }

  migrateOrdinaryNotes() {
    if (!this.ordinaryNotes || !this.data) return;
    const notes = this.data.items.filter(
      (item) => item.kind === 'note' && !item.sensitive,
    );
    if (!notes.length) return;
    const ids = new Set(notes.map((note) => note.id));
    this.ordinaryNotes.save([
      ...this.ordinaryNotes.load().filter((note) => !ids.has(note.id)),
      ...notes,
    ]);
    this.mutate(() => {
      this.requireData().items = this.requireData().items.filter(
        (item) => !ids.has(item.id),
      );
    });
  }

  private publicNoteSummaries(scope?: string, allScopes = false) {
    const notes =
      this.ordinaryNotes?.summaries?.() ||
      this.ordinaryNotes?.load().map(summaryOf) ||
      [];
    return notes.filter(
      (note) => allScopes || !note.scope || note.scope === scope,
    );
  }

  private publicNote(id: string, scope?: string) {
    const summary = this.publicNoteSummaries(undefined, true).find(
      (note) => note.id === id,
    );
    if (!summary || (summary.scope && summary.scope !== scope))
      return undefined;
    return this.ordinaryNotes?.get
      ? this.ordinaryNotes.get(id)
      : this.ordinaryNotes?.load().find((entry) => entry.id === id);
  }

  isOrdinaryNote(id: string) {
    return this.publicNoteSummaries(undefined, true).some(
      (note) => note.id === id,
    );
  }

  noteSummaries() {
    const status = this.status(undefined, true);
    const ordinaryIds = new Set(
      this.publicNoteSummaries(undefined, true).map((note) => note.id),
    );
    return status.items
      .filter((item) => item.kind === 'note')
      .map((item) => ({ ...item, sensitive: !ordinaryIds.has(item.id) }));
  }

  moveNote(id: string, destination?: string) {
    this.assertScopeWritable(destination);
    if (this.isOrdinaryNote(id) && this.ordinaryNotes) {
      const note = this.publicNote(
        id,
        this.publicNoteSummaries(undefined, true).find(
          (entry) => entry.id === id,
        )?.scope,
      )!;
      this.assertScopeWritable(note.scope);
      const next = { ...note, scope: destination };
      if (this.ordinaryNotes.upsert) this.ordinaryNotes.upsert(next);
      else
        this.ordinaryNotes.save(
          this.ordinaryNotes
            .load()
            .map((item) => (item.id === id ? next : item)),
        );
      this.changed();
      if (note.todo) todosChanged();
      return;
    }
    const data = this.requireData();
    const item = data.items.find(
      (entry) => entry.id === id && entry.kind === 'note',
    );
    if (!item) throw new Error('Note unavailable.');
    this.assertScopeWritable(item.scope);
    this.mutate(() => {
      item.scope = destination;
    });
  }

  /** Metadata is enough for discovery; only content requests load note bodies. */
  aiNoteSummaries(scope?: string) {
    this.checkNoteAccess();
    return this.publicNoteSummaries(scope).filter(note => note.allowAI && !note.sensitive);
  }

  /** Count only: todo lists in scope that the user has not shared with AI. */
  hiddenAITodoLists(scope?: string) {
    this.checkNoteAccess();
    return this.publicNoteSummaries(scope).filter(
      (note) => note.noteType === 'todo' && (!note.allowAI || note.sensitive),
    ).length;
  }

  aiNotes(scope?: string, todosOnly = false) {
    return this.aiNoteSummaries(scope).filter(note => !todosOnly || note.noteType === 'todo').flatMap(note => {
      const item = this.ordinaryNotes?.get
        ? this.ordinaryNotes.get(note.id)
        : this.ordinaryNotes?.load().find(entry => entry.id === note.id);
      return item?.allowAI && !item.sensitive ? [item] : [];
    });
  }

  search(query: string, scope?: string, origin?: string) {
    this.checkNoteAccess();
    const site = origin ? new URL(origin).origin : undefined;
    const tasks = this.status().locked ? new Map(this.aiNotes(scope, true).map(note => [note.id, note])) : undefined;
    return searchRecords(
      (tasks
        ? this.aiNoteSummaries(scope).map(note => tasks.get(note.id) || {...note,password:'',fields:[],notes:''})
        : this.records(scope)
      ).filter((item) => !site || !item.origin || item.origin === site),
      query,
    );
  }

  readSafe(
    id: string,
    scope?: string,
    offset = 0,
    origin: string | undefined = undefined,
  ) {
    this.checkNoteAccess();
    const ordinary = this.publicNote(id, scope);
    let available: VaultItem[] = [];
    if (ordinary) available = [ordinary];
    else if (!this.status().locked) available = this.records(scope);
    const item = available.find(
      (entry) =>
        entry.id === id &&
        entry.allowAI &&
        (!origin || !entry.origin || entry.origin === new URL(origin).origin),
    );
    if (!item) throw new Error('Record unavailable or AI access disabled.');
    const safe = safeRecord(item);
    const text = safe.document?.text || safe.notes;
    const start = Number.isInteger(offset) && offset >= 0 ? offset : 0;
    const result = {
      ...safe,
      origin: safe.origin.slice(0, 512),
      fields: safe.fields
        .slice(0, 30)
        .map((field) => ({ ...field, value: field.value.slice(0, 500) })),
      notes: safe.document ? '' : text.slice(start, start + 2000),
      document: safe.document
        ? { name: safe.document.name, text: text.slice(start, start + 2000) }
        : undefined,
      nextOffset: text.length > start + 2000 ? start + 2000 : null,
    };
    while (JSON.stringify(result).length > 4000 && result.fields.length)
      result.fields.pop();
    return result;
  }

  private checkNoteAccess() {
    const status = this.status();
    if (status.initialized && (!status.enabled || !status.ai))
      throw new Error('Personal Data AI access is disabled.');
  }

  private checkAccess(ai: boolean) {
    const data = this.requireData();
    if (!data.enabled || (ai && !data.ai) || (!ai && !data.autofill))
      throw new Error('Personal Data access is disabled.');
  }

  refreshSummary() {
    this.persist();
  }

  edit(id: string, scope?: string) {
    const item =
      this.publicNote(id, scope) ||
      this.records(scope).find((saved) => saved.id === id);
    if (!item) throw new Error('Saved item unavailable.');
    return JSON.parse(JSON.stringify(item)) as VaultItem;
  }

  changePassword(password: string) {
    this.requireData();
    if (
      typeof password !== 'string' ||
      password.length < 12 ||
      password.length > 1024
    )
      throw new Error('Use a master password of at least 12 characters.');
    const oldKey = this.key!;
    const oldSalt = this.salt!;
    this.salt = randomBytes(32);
    this.key = scryptSync(password, this.salt, 32, {
      N: 32768,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    });
    try {
      this.persist();
      oldKey.fill(0);
    } catch {
      this.key.fill(0);
      this.key = oldKey;
      this.salt = oldSalt;
      throw new Error('Unable to update master password.');
    }
  }

  /** Opening a note counts as using it. Never blocks reading the note. */
  touchNote(id: string) {
    try {
      this.ordinaryNotes?.touch?.(id);
    } catch {
      /* It keeps its last recorded use. */
    }
  }

  /**
   * Unlocked notes not used since `cutoff`, leaving out unread notes, any with
   * a to-do (done or not) and those in `keep` or a group the caller excludes.
   */
  unusedNotes(
    cutoff: number,
    keep: ReadonlySet<string>,
    available: (scope: string) => boolean = () => true,
  ) {
    const unused = new Set(this.ordinaryNotes?.unusedSince?.(cutoff) || []);
    return this.publicNoteSummaries(undefined, true).filter((summary) => {
      if (
        !unused.has(summary.id) ||
        keep.has(summary.id) ||
        summary.asRead === false ||
        summary.noteType === 'todo' ||
        (summary.scope && !available(summary.scope))
      )
        return false;
      try {
        const note = this.ordinaryNotes?.get?.(summary.id);
        return (
          !!note && !note.todo && !/^\s*[-+*]\s+\[[ xX]\]/m.test(note.notes || '')
        );
      } catch {
        return false;
      }
    });
  }

  delete(id: string, scope?: string) {
    if (this.isOrdinaryNote(id) && this.ordinaryNotes) {
      const note = this.publicNoteSummaries(undefined, true).find(
        (item) => item.id === id,
      )!;
      if (note.scope && note.scope !== scope)
        throw new Error('Record outside this group.');
      this.assertScopeWritable(note.scope);
      if (this.ordinaryNotes.remove) this.ordinaryNotes.remove(id);
      else
        this.ordinaryNotes.save(
          this.ordinaryNotes.load().filter((item) => item.id !== id),
        );
      this.changed();
      if (note.noteType === 'todo') todosChanged();
      return;
    }
    const data = this.requireData();
    const item = data.items.find((entry) => entry.id === id);
    if (item?.scope !== scope)
      throw new Error('Only records belonging to this scope can be deleted.');
    this.mutate(() => {
      data.hookNotifications = (data.hookNotifications || []).filter(
        (grant) => grant.recordId !== id,
      );
      data.items = data.items.filter((entry) => entry.id !== id);
      data.overrides = (data.overrides || []).filter(
        (entry) => entry.recordId !== id,
      );
    });
  }

  matchingItems(
    origin: string,
    ai = false,
    scope: string | undefined = undefined,
  ): VaultItem[] {
    this.checkAccess(ai);
    const target = secureOrigin(origin);
    return this.records(scope).filter(
      (item) =>
        (item.origin === target || !item.origin) && (!ai || item.allowAI),
    );
  }

  matching(origin: string, ai = false, scope: string | undefined = undefined) {
    return this.matchingItems(origin, ai, scope).map(summaryOf);
  }

  forFill(
    id: string,
    origin: string,
    ai = false,
    scope: string | undefined = undefined,
  ): VaultItem {
    const item = this.matchingItems(origin, ai, scope).find(
      (item) => item.id === id,
    );
    if (!item)
      throw new Error('This account is not authorized for this website.');
    return {
      ...item,
      origin: secureOrigin(origin),
    };
  }
}
