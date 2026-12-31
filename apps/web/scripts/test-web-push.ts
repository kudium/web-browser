// Loopback only. The browser test cannot contact the production service.
import { Hono } from "hono";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connect } from "../src/db";
import { webPushRoutes } from "../src/web-push";
const url = process.env.TEST_DATABASE_URL;
if (!url)
  throw Error("Set TEST_DATABASE_URL to a disposable PostgreSQL database.");
const { db, client } = connect(url);
const app = new Hono();
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch: app.fetch,
  idleTimeout: 40,
});
try {
  await migrate(db, {
    migrationsFolder: new URL("../drizzle", import.meta.url).pathname,
  });
  const origin = server.url.origin;
  app.route("/v1/push", webPushRoutes(db, origin, 5000));
  const child = Bun.spawn(["node", ".erb/scripts/run-web-push.cjs"], {
    cwd: new URL("../../browser/", import.meta.url).pathname,
    env: { ...process.env, KUDIUM_TEST_PUSH_ORIGIN: origin },
    stdout: "inherit",
    stderr: "inherit",
  });
  process.exitCode = await child.exited;
} finally {
  await server.stop(true);
  await client.end();
}
