import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { connect } from '../src/db';
import {
  relayAudit,
  relayClients,
  relayCodes,
  relayDevices,
  relayTokens,
} from '../src/schema';
import { PostgresRelayStore } from '../src/relay/postgres-store';
import { createRelay } from '../src/relay/routes';
import { RelayService } from '../src/relay/service';
import type { RelayCode } from '../src/relay/store';
const url = process.env.TEST_DATABASE_URL;
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
describe.skipIf(!url)(
  'durable relay (dedicated PostgreSQL test database)',
  () => {
    const { db, client } = connect(url!);
    const account = 'relay-test-' + randomUUID();
    const deviceIds: string[] = [];
    const clientIds: string[] = [];
    const services: RelayService[] = [];
    const setup = () => {
      const store = new PostgresRelayStore(db),
        service = new RelayService(store);
      services.push(service);
      const app = createRelay({
        store,
        service,
        authenticate: async (token) => {
          if (token === 'test-account') return account;
          throw Error('unauthorized');
        },
      });
      return { store, service, app };
    };
    beforeAll(async () => {
      await migrate(db, {
        migrationsFolder: new URL('../drizzle', import.meta.url).pathname,
      });
    });
    afterAll(async () => {
      services.forEach((s) => s.stop());
      for (const id of deviceIds)
        await db.delete(relayDevices).where(eq(relayDevices.id, id));
      for (const id of clientIds)
        await db.delete(relayClients).where(eq(relayClients.clientId, id));
      await client.end();
    });
    test('the same device URL and authorized connector survive browser and cloud restarts', async () => {
      let h = setup();
      const created = await h.app.request('https://relay.test/relay/devices', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-account',
          'Content-Type': 'application/json',
        },
        body: '{"name":"Test browser"}',
      });
      expect(created.status).toBe(201);
      const device = await created.json();
      deviceIds.push(device.deviceId);
      await h.store.updateDevice(device.deviceId, { enabled: true });
      const clientId = randomUUID();
      clientIds.push(clientId);
      await h.store.createClient({
        clientId,
        name: 'Test assistant',
        redirectUris: ['https://assistant.test/callback'],
        createdAt: Date.now(),
      });
      const access = 'kr_' + randomUUID(),
        id = randomUUID();
      await h.store.saveToken({
        id,
        hash: hash(access),
        deviceId: device.deviceId,
        clientId,
        name: 'Assistant',
        ceiling: 'standard',
        scope: 'mcp',
        createdAt: Date.now(),
        expiresAt: Date.now() + 60000,
      });
      const address = device.urls.path;
      const post = () =>
        h.app.request(address, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${access}`,
            'Content-Type': 'application/json',
          },
          body: '{"jsonrpc":"2.0","id":1,"method":"initialize"}',
        });
      const attach = () => {
        let handler: ReturnType<RelayService['attach']>;
        handler = h.service.attach(
          device.deviceId,
          {
            close: () => {},
            send: (frame) => {
              if (frame.type === 'request')
                queueMicrotask(
                  () =>
                    void handler.onFrame(
                      JSON.stringify({
                        type: 'response',
                        id: frame.id,
                        status: 200,
                        session: randomUUID(),
                        body: '{"jsonrpc":"2.0","id":1,"result":{}}',
                      }),
                    ),
                );
            },
          },
          device.urls,
        );
        return handler;
      };
      let browser = attach();
      expect((await post()).status).toBe(200);
      browser.onClose();
      expect((await post()).status).toBe(503);
      browser = attach();
      expect((await post()).status).toBe(200);
      h.service.stop();
      h = setup();
      // Valid authorization stays valid while the restarted browser is offline.
      expect((await post()).status).toBe(503);
      expect(
        (
          await h.app.request(
            'https://relay.test/relay/devices/' + device.deviceId,
            { headers: { Authorization: `Bearer ${device.deviceToken}` } },
          )
        ).status,
      ).toBe(200);
      expect((await h.store.getClient(clientId))?.name).toBe('Test assistant');
      browser = attach();
      expect((await post()).status).toBe(200);
      expect((await h.store.listDevices(account)).map((d) => d.id)).toEqual([
        device.deviceId,
      ]);
      await h.store.updateToken(device.deviceId, id, { revokedAt: Date.now() });
      const revoked = await post();
      expect(revoked.status).toBe(401);
      expect(await revoked.json()).toMatchObject({error:'invalid_token',code:'authorization_revoked',retryable:false,recovery:'reauthorize'});
      await db.update(relayTokens).set({revokedAt:null,expiresAt:Date.now()-1}).where(eq(relayTokens.id,id));
      const expired=await post();
      expect(expired.status).toBe(401);
      expect(await expired.json()).toMatchObject({code:'authorization_expired'});
      const missing=await h.app.request('https://relay.test/relay/d/0000000000000000/mcp',{method:'POST',headers:{Authorization:`Bearer ${access}`,'Content-Type':'application/json'},body:'{}'});
      expect(missing.status).toBe(401);
      expect(await missing.json()).toMatchObject({code:'device_not_found'});
    });
    test('authorization codes are hashed, survive recreation and can be consumed only once', async () => {
      const store = new PostgresRelayStore(db),
        id = randomUUID();
      deviceIds.push(id);
      await store.createDevice({
        id,
        accountId: account,
        name: 'codes',
        tokenHash: hash(randomUUID()),
        enabled: true,
        createdAt: Date.now(),
      });
      const code: RelayCode = {
        code: randomUUID(),
        deviceId: id,
        clientId: 'client',
        redirectUri: 'https://assistant.test/callback',
        challenge: 'challenge',
        scope: 'mcp',
        name: 'Assistant',
        ceiling: 'standard',
        expiresAt: Date.now() + 60000,
      };
      await store.saveCode(code);
      const raw = (
        await db.select().from(relayCodes).where(eq(relayCodes.deviceId, id))
      )[0];
      expect(raw.code).toBe(hash(code.code));
      const restarted = new PostgresRelayStore(db);
      const results = await Promise.all([
        restarted.takeCode(code.code),
        store.takeCode(code.code),
      ]);
      expect(results.filter(Boolean)).toEqual([code]);
    });
    test('device removal cascades grants and audit retention stays bounded under concurrent writes', async () => {
      const store = new PostgresRelayStore(db),
        id = randomUUID();
      deviceIds.push(id);
      await store.createDevice({
        id,
        accountId: account,
        name: 'audit',
        tokenHash: hash(randomUUID()),
        enabled: true,
        createdAt: Date.now(),
      });
      const row = {
        deviceId: id,
        tokenId: 'token',
        at: Date.now(),
        status: 200,
        durationMs: 1,
      };
      await db
        .insert(relayAudit)
        .values(Array.from({ length: 501 }, () => row));
      await Promise.all([
        store.addAudit({ ...row, method: 'tools/list' }),
        store.addAudit({ ...row, method: 'initialize' }),
      ]);
      expect(await store.listAudit(id, 1000)).toHaveLength(500);
      await store.saveToken({
        id: randomUUID(),
        hash: hash(randomUUID()),
        deviceId: id,
        clientId: 'client',
        name: 'Assistant',
        ceiling: 'standard',
        scope: 'mcp',
        createdAt: Date.now(),
        expiresAt: Date.now() + 60000,
      });
      await store.deleteDevice(id);
      expect(await store.listTokens(id)).toEqual([]);
      expect(await store.listAudit(id, 10)).toEqual([]);
    });
  },
);
