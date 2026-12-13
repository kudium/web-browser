# Persistent web sign-in

Web sign-in uses a 400-day session and persistent, HttpOnly, Secure,
SameSite=Lax cookie. Chromium caps cookies at 400 days, so a literal forever
cookie is not available. Returning users renew the session after one day of
activity and can continue without signing in again. Browser restarts do not
discard persistent cookies. Clearing cookies, signing out, session revocation
or more than 400 days without visiting still requires sign-in.

The previous configuration used seven days. Server-rendered pages also read
the session without forwarding Better Auth's renewal headers, leaving the
browser with its original cookie expiry even when the database renewed it.
`webSession` now forwards renewal and deletion cookies to the page response.
Remembered visitors to public pages renew too. Reads are shared per request;
assets and anonymous page visits do not trigger a session lookup. There is no
polling or background timer. Bearer authentication keeps its separate headers
and cannot fall back to a browser cookie.

Valid sessions from the old build upgrade on their next page visit. Expired
or revoked sessions are not restored. Password-reset revocation, device
authorization, CSRF checks and database-backed session validation remain active.

Run `npm run check:web` and, with a dedicated localhost test database:

```
TEST_DATABASE_URL=postgres://localhost:5432/kudium_hooks_repository_test \
  bun test --cwd apps/web test/auth.test.ts test/device-auth.test.ts test/hook-marketplace.test.ts
```

Tests cover persistent cookie lifetime, renewal on public/account/hook pages,
upgrading old sessions, daily renewal thresholds, deletion of expired cookies,
shared reads, asset/anonymous skips, sign-out, password reset and signed desktop
credentials. Credentials and cookie contents must never be printed in logs.
