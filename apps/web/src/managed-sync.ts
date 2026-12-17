import { validateSyncedLogins } from "./sync-protocol/passwords";
import { validateSyncedPersonalData } from "./sync-protocol/personalData";
import { randomBytes, createHash } from "node:crypto";
import { HTTPException } from "hono/http-exception";
import {
  encryptSyncRecord,
  decryptSyncRecord,
} from "./sync-protocol/encryption";
import { validateSyncedNotes } from "./sync-protocol/notes";
import { z } from "zod";
import { opaqueId } from "./validation";
import { validateSyncCustomizations } from "./sync-protocol/syncCustomizations";
import { accountKeyRecords, type syncStore } from "./sync";
import type { Envelope } from "./validation";

const label = z.string().max(256);
const webUrl = z
  .string()
  .max(8192)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        ["http:", "https:"].includes(url.protocol) &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  });
// Loose objects: browsers gain synced fields before this page knows them. They
// are kept, not rejected, so a browser update can never hide a whole backup.
const tabSchema = z.looseObject({
  id: opaqueId,
  sessionId: opaqueId,
  spaceId: opaqueId,
  folderId: opaqueId.optional(),
  name: label,
  sessionName: label.optional(),
  homeUrl: webUrl,
});
const snapshotSchema = z.looseObject({
  version: z.literal(1),
  deviceId: opaqueId,
  createdAt: z.number().int().nonnegative(),
  workspace: z
    .looseObject({
      spaces: z
        .array(
          z.looseObject({
            id: opaqueId,
            name: label,
            folders: z
              .array(z.looseObject({ id: opaqueId, name: label }))
              .max(500),
          }),
        )
        .max(200),
      apps: z.array(tabSchema).max(5000),
      developer: z.array(z.unknown()).max(1000).optional(),
    })
    .optional(),
  openTabs: z
    .array(
      z.looseObject({
        id: opaqueId,
        sessionId: opaqueId,
        spaceId: opaqueId,
        title: label,
        url: webUrl,
      }),
    )
    .max(5000)
    .optional(),
});
const validateIncomingSnapshot = (value: unknown) => {
  const snapshot = snapshotSchema.parse(value);
  if (snapshot.workspace?.developer)
    validateSyncCustomizations(snapshot.workspace.developer);
  return snapshot;
};

const vaultCategories = ["personal", "forms", "documents", "passwords"] as const;
export const clearCategories = [
  "notes",
  "workspace",
  "hooks",
  ...vaultCategories,
  "all",
] as const;
export type ClearCategory = (typeof clearCategories)[number];
/** The page a saved item appears on. Keep in step with public/account-data.js. */
function vaultCategory(item: any): (typeof vaultCategories)[number] {
  if (item?.kind === "login") return "passwords";
  if (item?.document) return "documents";
  return item?.origin && item.fields?.length ? "forms" : "personal";
}
const chunkBytes = 4 * 1024 * 1024;
const chunkPrefix = (deviceId: string) =>
  `personalblob_${createHash("sha256").update(deviceId).digest("hex").slice(0, 16)}_`;
/** Why a backup could not be read, without any of its contents. */
function unreadableReason(error: unknown) {
  if (error instanceof z.ZodError)
    return error.issues
      .slice(0, 3)
      .map((issue) => `${issue.code} at ${issue.path.join(".")}`)
      .join(", ");
  if (error instanceof HTTPException) return `status ${error.status}`;
  // Built-in errors can quote the value they failed on.
  return error instanceof Error && error.constructor === Error
    ? error.message
    : "malformed";
}

export const managedKeyRecord = "account_managed_key_v1";
const proofRecord = "account_key_check_v1";
type Store = ReturnType<typeof syncStore>;
async function optionalRecord(store: Store, account: string, id: string) {
  try {
    return await store.get(account, id);
  } catch (error) {
    if (error instanceof HTTPException && error.status === 404)
      return undefined;
    throw error;
  }
}
export function managedSync(store: Store, masterKey: Buffer) {
  if (masterKey.length !== 32)
    throw new Error("SYNC_MASTER_KEY must decode to 32 bytes");
  async function key(account: string, migrationKey?: string): Promise<Buffer> {
    const saved = await optionalRecord(store, account, managedKeyRecord);
    if (saved?.envelope) {
      let payload: { account: string; key: string };
      try {
        payload = decryptSyncRecord(saved.envelope, masterKey) as typeof payload;
      } catch {
        console.error("Account sync key could not be unlocked");
        throw new HTTPException(503, { message: "account_key_unavailable" });
      }
      if (payload.account !== account) throw new Error("Account key mismatch");
      return decodeKey(payload.key);
    }
    const proof = await optionalRecord(store, account, proofRecord);
    if (proof?.envelope && !migrationKey)
      throw new HTTPException(409, { message: "recovery_key_required" });
    const selected = migrationKey ? decodeKey(migrationKey) : randomBytes(32);
    try {
      if (proof?.envelope) verifyProof(proof.envelope, selected, account);
      const wrapped = encryptSyncRecord(
        { account, key: selected.toString("base64url") },
        masterKey,
        managedKeyRecord,
      );
      try {
        await store.write(
          account,
          managedKeyRecord,
          saved?.revision ?? 0,
          wrapped,
        );
      } catch (error) {
        if (error instanceof HTTPException && error.status === 409)
          return key(account);
        throw error;
      }
      if (!proof?.envelope) {
        try {
          await store.write(
            account,
            proofRecord,
            proof?.revision ?? 0,
            encryptSyncRecord(
              { kind: "kudium-sync-key", accountId: account },
              selected,
              proofRecord,
            ),
          );
        } catch (error) {
          if (!(error instanceof HTTPException) || error.status !== 409)
            throw error;
          const current = await store.get(account, proofRecord);
          if (!current.envelope) throw new Error("Sync key changed");
          verifyProof(current.envelope, selected, account);
        }
      }
      return Buffer.from(selected);
    } finally {
      selected.fill(0);
    }
  }
  async function readPersonal(
    value: any,
    dataKey: Buffer,
    read: (id: string) => Promise<Envelope>,
  ): Promise<unknown> {
    const prefix = chunkPrefix(String(value.deviceId));
    if (
      !Array.isArray(value.chunks) ||
      value.chunks.length > 10 ||
      !value.chunks.length ||
      value.chunks.some(
        (id: unknown) =>
          typeof id !== "string" ||
          !id.startsWith(prefix) ||
          !/^[a-f0-9]{64}$/.test(id.slice(prefix.length)),
      )
    )
      throw new Error("Invalid personal data manifest");
    const buffers: Buffer[] = [];
    try {
      for (const id of value.chunks) {
        const payload = decryptSyncRecord(await read(id), dataKey) as any;
        if (
          typeof payload.data !== "string" ||
          payload.data.length > 5592408 ||
          createHash("sha256").update(payload.data).digest("hex") !==
            id.slice(prefix.length)
        )
          throw new Error("Invalid personal data chunk");
        const bytes = Buffer.from(payload.data, "base64");
        if (bytes.toString("base64") !== payload.data)
          throw new Error("Invalid personal data chunk");
        buffers.push(bytes);
      }
      return JSON.parse(Buffer.concat(buffers).toString("utf8"));
    } finally {
      buffers.forEach((buffer) => buffer.fill(0));
    }
  }
  function decryptBackup(id: string, envelope: Envelope, dataKey: Buffer) {
    const value = decryptSyncRecord(envelope, dataKey) as any;
    if (
      value?.version !== 1 ||
      id !== `${id.slice(0, id.indexOf("_"))}_${value.deviceId}`
    )
      throw new Error("Backup does not match its device");
    return value;
  }
  /** One backup that cannot be read must not hide the others. */
  async function list(account: string) {
    const dataKey = await key(account);
    try {
      const records: {
        id: string;
        revision: number;
        category: string;
        value: any;
      }[] = [];
      let unreadable = 0;
      for (const { id, revision, envelope } of await store.backups(account)) {
        const kind = id.slice(0, id.indexOf("_"));
        try {
          let value = decryptBackup(id, envelope!, dataKey);
          if (kind === "personal")
            value = {
              version: 1,
              deviceId: value.deviceId,
              items: validateSyncedPersonalData(
                await readPersonal(value, dataKey, async (chunk) => {
                  const row = await store.get(account, chunk);
                  if (!row.envelope)
                    throw new Error("Personal data backup is incomplete");
                  return row.envelope;
                }),
              ),
            };
          else if (kind === "passwords")
            value = {
              version: 1,
              deviceId: value.deviceId,
              items: validateSyncedLogins(value.items).map((item, index) => ({
                ...item,
                id: String(index),
                kind: "login",
              })),
            };
          else if (kind === "notes")
            value = { ...value, items: validateSyncedNotes(value.items) };
          else value = validateIncomingSnapshot(value);
          records.push({
            id,
            revision,
            category: kind === "device" ? "workspace" : kind,
            value,
          });
        } catch (error) {
          unreadable += 1;
          console.warn(
            `Account backup unreadable (${kind}): ${unreadableReason(error)}`,
          );
        }
      }
      return { records, unreadable };
    } finally {
      dataKey.fill(0);
    }
  }
  /**
   * Permanently removes one kind of data from every cloud backup. Devices keep
   * their own copy: a removed or emptied record never deletes anything locally.
   */
  async function clear(account: string, category: ClearCategory) {
    if (category === "all") {
      const all = (id: string) => !accountKeyRecords.includes(id);
      // Needs no key, so it also works when a backup cannot be read.
      await store.revise(account, async ({ ids }) => ({
        changes: new Map(ids.filter(all).map((id) => [id, null])),
        forget: all,
      }));
      return { skipped: 0 };
    }
    const vault = (vaultCategories as readonly string[]).includes(category);
    const family = vault
      ? category === "passwords"
        ? /^(?:personal|personalblob|passwords)_/
        : /^(?:personal|personalblob)_/
      : { notes: /^notes_/, workspace: /^(?:device|workspace)_/, hooks: /^device_/ }[
          category as "notes" | "workspace" | "hooks"
        ];
    const dataKey = await key(account);
    let skipped = 0;
    try {
      await store.revise(account, async ({ ids, read }) => {
        const changes = new Map<string, Envelope | null>();
        const put = (id: string, value: unknown) =>
          changes.set(id, encryptSyncRecord(value, dataKey, id));
        for (const id of ids) {
          if (!family.test(id) || id.startsWith("personalblob_")) continue;
          if (/^(?:notes|passwords)_/.test(id)) {
            changes.set(id, null);
            continue;
          }
          try {
            if (id.startsWith("workspace_")) {
              const value = decryptSyncRecord(await read(id), dataKey) as any;
              const entries = value.entries.filter(
                (entry: any) => entry.kind === "preference",
              );
              if (!entries.length) changes.set(id, null);
              else if (entries.length !== value.entries.length)
                put(id, { ...value, entries });
              continue;
            }
            const value = decryptBackup(id, await read(id), dataKey);
            if (id.startsWith("device_")) {
              const { workspace, openTabs, ...rest } = value;
              const { developer, ...pages } = workspace || {};
              let next: any;
              if (category === "hooks") {
                if (!developer) continue;
                next = { ...value, workspace: pages };
              } else {
                if (!workspace && !openTabs) continue;
                next = developer?.length
                  ? { ...rest, workspace: { spaces: [], apps: [], developer } }
                  : rest;
              }
              if (next.workspace || next.openTabs || next.preferences)
                put(id, next);
              else changes.set(id, null);
              continue;
            }
            const items = (await readPersonal(value, dataKey, read)) as any[];
            const kept = items.filter((item) => vaultCategory(item) !== category);
            if (kept.length === items.length) continue;
            const prefix = chunkPrefix(value.deviceId);
            const existing = ids.filter((chunk) => chunk.startsWith(prefix));
            const chunks: string[] = [];
            if (kept.length) {
              const bytes = Buffer.from(JSON.stringify(kept), "utf8");
              for (let at = 0; at < bytes.length; at += chunkBytes) {
                const data = bytes.subarray(at, at + chunkBytes).toString("base64");
                const chunk = prefix + createHash("sha256").update(data).digest("hex");
                chunks.push(chunk);
                if (!existing.includes(chunk)) put(chunk, { data });
              }
              bytes.fill(0);
              put(id, { ...value, chunks });
            } else changes.set(id, null);
            for (const chunk of existing)
              if (!chunks.includes(chunk)) changes.set(chunk, null);
          } catch (error) {
            // Only "Clear all" can remove a backup whose contents are unknown.
            skipped += 1;
            console.warn(
              `Account backup not cleared (${id.slice(0, id.indexOf("_"))}): ${unreadableReason(error)}`,
            );
          }
        }
        return { changes, forget: (id) => family.test(id) };
      });
      return { skipped };
    } finally {
      dataKey.fill(0);
    }
  }
  async function edit(
    account: string,
    id: string,
    revision: number,
    update: {
      itemId: string;
      title?: string;
      notes?: string;
      url?: string;
      remove?: boolean;
    },
  ) {
    if (!/^(?:device|notes)_[a-zA-Z0-9_-]+$/.test(id))
      throw new HTTPException(400, { message: "invalid_record_id" });
    const record = await store.get(account, id);
    if (!record.envelope)
      throw new HTTPException(404, { message: "record_not_found" });
    if (record.revision !== revision)
      throw new HTTPException(409, { message: "revision_conflict" });
    const dataKey = await key(account);
    try {
      const value = decryptSyncRecord(record.envelope, dataKey) as any;
      if (id.startsWith("notes_")) {
        const items = validateSyncedNotes(value.items);
        if (!items.some((item) => item.id === update.itemId))
          throw new HTTPException(404, { message: "note_not_found" });
        value.items = validateSyncedNotes(
          items.flatMap((item) =>
            item.id !== update.itemId
              ? [item]
              : update.remove
                ? []
                : [
                    {
                      ...item,
                      title: update.title ?? item.title,
                      notes: update.notes ?? item.notes,
                    },
                  ],
          ),
        );
      } else {
        const snapshot = validateIncomingSnapshot(value);
        if (
          !snapshot.workspace?.apps.some((item) => item.id === update.itemId) &&
          !snapshot.openTabs?.some((item) => item.id === update.itemId)
        )
          throw new HTTPException(404, { message: "tab_not_found" });
        if (snapshot.workspace)
          snapshot.workspace.apps = snapshot.workspace.apps.flatMap((item) =>
            item.id !== update.itemId
              ? [item]
              : update.remove
                ? []
                : [
                    {
                      ...item,
                      name: update.title ?? item.name,
                      homeUrl: update.url ?? item.homeUrl,
                    },
                  ],
          );
        if (snapshot.openTabs)
          snapshot.openTabs = snapshot.openTabs.flatMap((item) =>
            item.id !== update.itemId
              ? [item]
              : update.remove
                ? []
                : [
                    {
                      ...item,
                      title: update.title ?? item.title,
                      url: update.url ?? item.url,
                    },
                  ],
          );
        Object.assign(value, validateIncomingSnapshot(snapshot));
      }
      return store.write(
        account,
        id,
        revision,
        encryptSyncRecord(value, dataKey, id),
      );
    } finally {
      dataKey.fill(0);
    }
  }
  return { key, list, edit, clear };
}
function decodeKey(value: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(value))
    throw new HTTPException(400, { message: "invalid_sync_key" });
  const key = Buffer.from(value, "base64url");
  if (key.length !== 32 || key.toString("base64url") !== value)
    throw new HTTPException(400, { message: "invalid_sync_key" });
  return key;
}
function verifyProof(
  envelope: Parameters<typeof decryptSyncRecord>[0],
  key: Buffer,
  account: string,
) {
  try {
    const value = decryptSyncRecord(envelope, key) as any;
    if (value.kind !== "kudium-sync-key" || value.accountId !== account)
      throw new Error();
  } catch {
    throw new HTTPException(400, { message: "incorrect_recovery_key" });
  }
}
