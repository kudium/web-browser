import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { connect } from "../src/db";
import { webPushRoutes } from "../src/web-push";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("Web Push delivery on disposable PostgreSQL", () => {
  const { db, client } = connect(url!);
  const origin = "https://push.example";
  const routes = webPushRoutes(db, origin, 50);
  const token = () => "Bearer " + randomBytes(32).toString("base64url");
  const receiver = token();
  const other = token();
  const request = (
    path: string,
    authorization = receiver,
    method = "POST",
    body?: string,
  ) => routes.request(path, { method, headers: { authorization }, body });
  beforeAll(async () => {
    await migrate(db, {
      migrationsFolder: new URL("../drizzle", import.meta.url).pathname,
    });
  });
  afterAll(async () => {
    await client.end();
  });
  test("binds VAPID to the application and service, replaces topics and isolates receive and delete", async () => {
    const pair = await generateKeyPair("ES256");
    const { x, y } = await exportJWK(pair.publicKey);
    const key = Buffer.concat([
      Buffer.from([4]),
      Buffer.from(x!, "base64url"),
      Buffer.from(y!, "base64url"),
    ]).toString("base64url");
    const created = await request("/subscriptions", receiver, "POST", key);
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const sign = async (aud = origin, exp = "1h") =>
      "vapid t=" +
      (await new SignJWT({})
        .setProtectedHeader({ alg: "ES256" })
        .setAudience(aud)
        .setExpirationTime(exp)
        .sign(pair.privateKey)) +
      ", k=" +
      key;
    const post = (authorization: string, bytes = 160, ttl = "120") =>
      routes.request("/send/" + id, {
        method: "POST",
        headers: {
          authorization,
          TTL: ttl,
          Topic: "mail",
          "Content-Encoding": "aes128gcm",
        },
        body: new Uint8Array(bytes),
      });
    try {
      const valid = await sign();
      expect((await post(await sign("https://other.example"))).status).toBe(
        403,
      );
      expect((await post(await sign(origin, "48h"))).status).toBe(403);
      expect((await post("")).status).toBe(403);
      expect((await post(valid, 4097)).status).toBe(413);
      expect((await post(valid, 120, "-1")).status).toBe(400);
      expect((await post(valid)).status).toBe(201);
      expect((await post(valid, 170)).status).toBe(201);
      expect((await request("/inbox", other)).status).toBe(410);
      const pending = (await (await request("/inbox")).json()) as {
        id: string;
        payload: string;
      }[];
      expect(pending.length).toBe(1);
      expect(Buffer.from(pending[0].payload, "base64url").length).toBe(170);
      const path = "/messages/" + pending[0].id;
      await request(path, other, "DELETE");
      expect(await (await request("/inbox")).json()).toEqual(pending);
      await request(path, receiver, "DELETE");
      expect(await (await request("/inbox")).json()).toEqual([]);
      await request("/subscriptions/" + id, other, "DELETE");
      const waiting = request("/inbox");
      expect((await post(valid, 0)).status).toBe(201);
      expect(await (await waiting).json()).toHaveLength(1);
      await request("/subscriptions/" + id, receiver, "DELETE");
      expect((await post(valid)).status).toBe(410);
    } finally {
      await request("/subscriptions/" + id, receiver, "DELETE");
    }
  });
});
