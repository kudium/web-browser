import { createHash } from 'node:crypto';
import { and, desc, eq, lte, sql } from 'drizzle-orm';
import type { Database } from '../db';
import {
  relayAudit,
  relayClients,
  relayCodes,
  relayDevices,
  relayTokens,
} from '../schema';
import {
  RELAY_AUDIT_RETENTION,
  type RelayAuditRow,
  type RelayClient,
  type RelayCode,
  type RelayDevice,
  type RelayStore,
  type RelayToken,
} from './store';

const codeHash = (code: string) =>
  createHash('sha256').update(code).digest('hex');
const tokenRecord = (row: typeof relayTokens.$inferSelect): RelayToken => ({
  ...row,
  lastUsedAt: row.lastUsedAt ?? undefined,
  revokedAt: row.revokedAt ?? undefined,
});

/** Durable credentials/authorizations; sockets and pending calls remain transient. */
export class PostgresRelayStore implements RelayStore {
  constructor(private readonly db: Database) {}
  async createDevice(device: RelayDevice) {
    return (await this.db.insert(relayDevices).values(device).returning())[0];
  }
  async getDevice(id: string) {
    return (
      await this.db.select().from(relayDevices).where(eq(relayDevices.id, id))
    )[0];
  }
  async findDeviceByTokenHash(hash: string) {
    return (
      await this.db
        .select()
        .from(relayDevices)
        .where(eq(relayDevices.tokenHash, hash))
    )[0];
  }
  async listDevices(accountId: string) {
    return this.db
      .select()
      .from(relayDevices)
      .where(eq(relayDevices.accountId, accountId));
  }
  async updateDevice(
    id: string,
    patch: Partial<Pick<RelayDevice, 'enabled' | 'name' | 'tokenHash'>>,
  ) {
    return (
      await this.db
        .update(relayDevices)
        .set(patch)
        .where(eq(relayDevices.id, id))
        .returning()
    )[0];
  }
  async deleteDevice(id: string) {
    await this.db.delete(relayDevices).where(eq(relayDevices.id, id));
  }
  async createClient(client: RelayClient) {
    return (await this.db.insert(relayClients).values(client).returning())[0];
  }
  async getClient(clientId: string) {
    return (
      await this.db
        .select()
        .from(relayClients)
        .where(eq(relayClients.clientId, clientId))
    )[0];
  }
  async saveCode(code: RelayCode) {
    await this.db
      .delete(relayCodes)
      .where(lte(relayCodes.expiresAt, Date.now()));
    await this.db
      .insert(relayCodes)
      .values({ ...code, code: codeHash(code.code) });
  }
  async takeCode(code: string) {
    // Atomic delete/returning prevents concurrent exchanges from reusing a code.
    const row = (
      await this.db
        .delete(relayCodes)
        .where(eq(relayCodes.code, codeHash(code)))
        .returning()
    )[0];
    return row ? { ...row, code } : undefined;
  }
  async saveToken(token: RelayToken) {
    await this.db.insert(relayTokens).values(token);
  }
  async findTokenByHash(hash: string) {
    const row = (
      await this.db.select().from(relayTokens).where(eq(relayTokens.hash, hash))
    )[0];
    return row ? tokenRecord(row) : undefined;
  }
  async listTokens(deviceId: string) {
    return (
      await this.db
        .select()
        .from(relayTokens)
        .where(eq(relayTokens.deviceId, deviceId))
    ).map(tokenRecord);
  }
  async updateToken(
    deviceId: string,
    tokenId: string,
    patch: Partial<
      Pick<RelayToken, 'ceiling' | 'name' | 'revokedAt' | 'lastUsedAt'>
    >,
  ) {
    const row = (
      await this.db
        .update(relayTokens)
        .set(patch)
        .where(
          and(eq(relayTokens.deviceId, deviceId), eq(relayTokens.id, tokenId)),
        )
        .returning()
    )[0];
    return row ? tokenRecord(row) : undefined;
  }
  async addAudit(row: RelayAuditRow) {
    await this.db.transaction(async (tx) => {
      // Serialize retention per device, including concurrent requests.
      const device = await tx
        .select({ id: relayDevices.id })
        .from(relayDevices)
        .where(eq(relayDevices.id, row.deviceId))
        .for('update');
      if (!device.length) return;
      await tx.insert(relayAudit).values(row);
      await tx
        .delete(relayAudit)
        .where(
          and(
            eq(relayAudit.deviceId, row.deviceId),
            sql`${relayAudit.id} NOT IN (SELECT id FROM relay_audit WHERE device_id = ${row.deviceId} ORDER BY id DESC LIMIT ${RELAY_AUDIT_RETENTION})`,
          ),
        );
    });
  }
  async listAudit(deviceId: string, limit: number) {
    return (
      await this.db
        .select()
        .from(relayAudit)
        .where(eq(relayAudit.deviceId, deviceId))
        .orderBy(desc(relayAudit.id))
        .limit(Math.min(RELAY_AUDIT_RETENTION, Math.max(0, limit)))
    ).map(({ id, method, ...row }) => ({
      ...row,
      method: method ?? undefined,
    }));
  }
}
