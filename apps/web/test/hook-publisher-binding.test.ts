import { test, expect } from "bun:test";
import { hookRoutes } from "../src/hook-routes";
import type { Auth } from "../src/auth";
import type { Database } from "../src/db";
const auth = {
  options: { baseURL: "https://browser.kudium.com" },
  api: {
    getSession: async ({ headers }: { headers: Headers }) => ({
      headers: new Headers(),
      response:
        headers.get("Cookie") === "fixture=alice"
          ? {
              user: { id: "alice", email: "alice@example.test" },
              session: { id: "private" },
            }
          : null,
    }),
  },
} as unknown as Auth;
const app = hookRoutes({} as Database, auth);
test("explicit publisher discovery returns only the authenticated identity", async () => {
  const path = "/api/hooks/publishing-account";
  expect((await app.request(path)).status).toBe(401);
  const response = await app.request(path, {
    headers: { Cookie: "fixture=alice" },
  });
  expect(await response.json()).toEqual({
    id: "alice",
    email: "alice@example.test",
  });
});
test("a changed publisher cannot receive uploads or publish a reviewed package", async () => {
  for (const action of ["publish", "images"]) {
    const response = await app.request("/api/hooks/" + action, {
      method: "POST",
      headers: {
        Cookie: "fixture=alice",
        Origin: "https://browser.kudium.com",
        "Content-Type":
          action === "images" ? "multipart/form-data" : "application/json",
        "X-Kudium-Publisher": "bob",
      },
      body: "{}",
    });
    expect(response.status).toBe(409);
  }
});
