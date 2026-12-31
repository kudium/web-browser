import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { importJWK, jwtVerify } from "jose";
import { serviceOrigin } from "./config";
import type { Database } from "./db";
import {
  pushMessages as messages,
  pushSubscriptions as subscriptions,
} from "./schema";

const opaque = /^[\w-]{43}$/;
const receiverHash = (header?: string) => {
  const token = header?.match(/^Bearer ([\w-]{43})$/)?.[1];
  return token && createHash("sha256").update(token).digest("hex");
};

async function publicKey(key: string) {
  const point = Buffer.from(key, "base64url");
  if (
    point.length !== 65 ||
    point[0] !== 4 ||
    point.toString("base64url") !== key
  )
    throw Error("Invalid application server key");
  return importJWK(
    {
      kty: "EC",
      crv: "P-256",
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33).toString("base64url"),
    },
    "ES256",
  );
}

// RFC 8292 restricted subscriptions. The audience is configured by the service,
// never derived from a forwarded Host header or supplied by the sender.
async function authorize(
  authorization: string,
  expected: string,
  audience: string,
) {
  if (authorization.length > 4096 || !/^vapid\s/i.test(authorization))
    return false;
  const params = new Map(
    authorization
      .slice(6)
      .trim()
      .split(/\s*,\s*/)
      .map((pair) => {
        const i = pair.indexOf("=");
        return [pair.slice(0, i), pair.slice(i + 1)] as const;
      }),
  );
  if (params.get("k") !== expected || !params.get("t")) return false;
  try {
    const { payload } = await jwtVerify(
      params.get("t")!,
      await publicKey(expected),
      {
        audience,
        algorithms: ["ES256"],
        requiredClaims: ["exp", "aud"],
      },
    );
    return (
      payload.aud === audience &&
      payload.exp! <= Math.floor(Date.now() / 1000) + 86400
    );
  } catch {
    return false;
  }
}

export async function cleanPushQueue(db: Database) {
  await db.delete(messages).where(lt(messages.expires, new Date()));
  await db.delete(subscriptions).where(lt(subscriptions.expires, new Date()));
}

export function webPushRoutes(
  db: Database,
  audience = serviceOrigin,
  waitMs = 25000,
) {
  const app = new Hono<{ Bindings: { remoteAddress?: string } }>();
  const listeners = new Map<string, () => void>();
  // Bound anonymous registrations as well as per-endpoint delivery and storage.
  const limits = new Map<string, number>();
  let minute = 0;
  const limited = (key: string, max: number) => {
    const now = Math.floor(Date.now() / 60000);
    if (minute !== now) {
      limits.clear();
      minute = now;
    }
    const n = limits.get(key) || 0;
    if (n >= max || (!n && limits.size >= 50000)) return true;
    limits.set(key, n + 1);
    return false;
  };
  app.use("*", bodyLimit({ maxSize: 4096 }));
  app.use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  app.post("/subscriptions", async (c) => {
    const receiver = receiverHash(c.req.header("Authorization"));
    if (!receiver) return c.body(null, 401);
    if (
      limited("new:" + (c.env?.remoteAddress || "local"), 120) ||
      limited(receiver, 20)
    )
      return c.body(null, 429);
    const applicationKey = await c.req.text();
    try {
      await publicKey(applicationKey);
    } catch {
      return c.body(null, 400);
    }
    const id = randomBytes(32).toString("base64url");
    const expires = new Date(Date.now() + 90 * 86400000);
    const created = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${receiver}, 0))`,
      );
      const rows = await tx
        .select({ id: subscriptions.id })
        .from(subscriptions)
        .where(eq(subscriptions.receiver, receiver))
        .limit(128);
      if (rows.length >= 128) return false;
      await tx
        .insert(subscriptions)
        .values({ id, receiver, applicationKey, expires });
      return true;
    });
    return created
      ? c.json({ id, expires: expires.getTime() }, 201)
      : c.body(null, 429);
  });
  app.delete("/subscriptions/:id", async (c) => {
    const receiver = receiverHash(c.req.header("Authorization"));
    if (!receiver) return c.body(null, 401);
    await db
      .delete(subscriptions)
      .where(
        and(
          eq(subscriptions.receiver, receiver),
          eq(subscriptions.id, c.req.param("id")),
        ),
      );
    return c.body(null, 204);
  });
  app.post("/send/:id", async (c) => {
    const id = c.req.param("id");
    if (!opaque.test(id)) return c.body(null, 404);
    const ttl = c.req.header("TTL") || "";
    const topic = c.req.header("Topic");
    if (
      !/^\d{1,10}$/.test(ttl) ||
      (topic !== undefined && !/^[\w-]{1,32}$/.test(topic))
    )
      return c.body(null, 400);
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(
        and(eq(subscriptions.id, id), gt(subscriptions.expires, new Date())),
      );
    if (!sub) return c.body(null, 410);
    if (
      !(await authorize(
        c.req.header("Authorization") || "",
        sub.applicationKey,
        audience,
      ))
    )
      return c.body(null, 403);
    if (limited("send:" + id, 60)) return c.body(null, 429);
    const bytes = Buffer.from(await c.req.arrayBuffer());
    if (bytes.length > 4096) return c.body(null, 413);
    if (
      bytes.length &&
      (c.req.header("Content-Encoding") !== "aes128gcm" || bytes.length < 103)
    )
      return c.body(null, 400);
    const seconds = Math.min(Number(ttl), 28 * 86400);
    const messageId = randomUUID();
    const queued = await db.transaction(async (tx) => {
      const [live] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.id, id))
        .for("update");
      if (!live) return 410;
      if (!seconds && !listeners.has(live.receiver)) return 201;
      await tx
        .delete(messages)
        .where(
          and(eq(messages.subscription, id), lt(messages.expires, new Date())),
        );
      if (topic)
        await tx
          .delete(messages)
          .where(and(eq(messages.subscription, id), eq(messages.topic, topic)));
      const queue = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.subscription, id))
        .limit(100);
      if (queue.length >= 100) return 429;
      await tx.insert(messages).values({
        id: messageId,
        subscription: id,
        payload: bytes.toString("base64url"),
        topic,
        expires: new Date(Date.now() + (seconds || 5) * 1000),
      });
      return 201;
    });
    if (queued !== 201) return c.body(null, queued);
    listeners.get(sub.receiver)?.();
    c.header("TTL", String(seconds));
    c.header("Location", audience + "/v1/push/messages/" + messageId);
    return c.body(null, 201);
  });
  // One outstanding wait for the browser, independent of its number of websites.
  // Register the wake-up before querying so a concurrent send cannot be missed.
  app.post("/inbox", async (c) => {
    const receiver = receiverHash(c.req.header("Authorization"));
    if (!receiver) return c.body(null, 401);
    if (listeners.has(receiver) || listeners.size >= 25000)
      return c.body(null, 429);
    const { signal } = c.req.raw;
    let wake!: () => void;
    const event = new Promise<void>((resolve) => {
      wake = resolve;
    });
    listeners.set(receiver, wake);
    const timer = setTimeout(wake, waitMs);
    signal.addEventListener("abort", wake, { once: true });
    try {
      const live = and(
        eq(subscriptions.receiver, receiver),
        gt(subscriptions.expires, new Date()),
      );
      const rows = await db
        .select({ id: subscriptions.id })
        .from(subscriptions)
        .where(live);
      if (!rows.length) return c.body(null, 410);
      const read = () =>
        db
          .select({
            id: messages.id,
            subscription: messages.subscription,
            payload: messages.payload,
          })
          .from(messages)
          .innerJoin(subscriptions, eq(subscriptions.id, messages.subscription))
          .where(and(live, gt(messages.expires, new Date())))
          .orderBy(messages.created)
          .limit(16);
      const pending = await read();
      if (pending.length || signal.aborted) return c.json(pending);
      await event;
      return c.json(signal.aborted ? [] : await read());
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", wake);
      listeners.delete(receiver);
    }
  });
  app.delete("/messages/:id", async (c) => {
    const receiver = receiverHash(c.req.header("Authorization"));
    if (!receiver) return c.body(null, 401);
    await db
      .delete(messages)
      .where(
        and(
          eq(messages.id, c.req.param("id")),
          sql`${messages.subscription} in (select id from push_subscriptions where receiver = ${receiver})`,
        ),
      );
    return c.body(null, 204);
  });
  return app;
}
