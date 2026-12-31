# Website push notifications

A website can send a notification after its last tab closes. The website must register an active HTTPS service worker and subscribe with `userVisibleOnly: true` and a VAPID application server key. Allow notifications and save that decision for the site in the relevant profile. A one-time grant ends with the document. Private windows, disposable profiles and Quick Tabs cannot create persistent subscriptions.

Kudium can receive pushes with no site page open. When the application quits, the service can hold messages until Kudium next runs, subject to the sender’s time to live. It cannot launch a fully quit application. macOS notification settings and Focus still control presentation.

## Delivery and privacy

1. The main process checks the requesting main frame, HTTPS origin, certificate, active worker scope, current group and saved permission. It stores subscriptions by login profile and exact scope in encrypted local storage. A registration requires secure storage.
2. Kudium registers a random endpoint with the service at `https://browser.kudium.com/v1/push`. The website receives a standard subscription with the endpoint, expiration time and public subscription keys. The private decryption key and device receiver token stay in the browser. The receiver authenticates to the service over HTTPS.
3. The website’s application server sends a Web Push request to the endpoint. The service checks VAPID signatures, expiration, audience and the registered sender key. It queues opaque encrypted messages in PostgreSQL. One authenticated long poll serves all subscriptions on the installation. Kudium decrypts messages locally, wakes the registered worker and dispatches a push event. No hidden page is required.
4. The worker can use `event.waitUntil` and `registration.showNotification`. Kudium shows a generic alert if the worker handles a push without showing one. A click dispatches `notificationclick` and supports same-origin `clients.openWindow` in the originating group. Locked groups suppress delivery and clicks. A message processed while locked is discarded.
5. Changing the site permission away from Allow, clearing the profile’s site data, removing the group, unregistering the worker or unsubscribing removes the local registration and requests server deletion. Server deletion is best effort while offline. Expired subscriptions must be renewed by the website.

The service stores a receiver hash shared across the installation, endpoint identifiers, application server public keys, expiry, message IDs, optional topics, timestamps and encrypted payloads. It can correlate subscriptions and delivery times for that receiver. It sees network addresses and VAPID headers. It does not need the browsing URL, account, group, cookies or plaintext message body. Avoid logging endpoint paths, authorization headers or payloads. Review public privacy disclosures and proxy logging before deployment.

## Compatibility and limits

The sender uses standard Web Push with VAPID and `aes128gcm`, or an empty push. The Electron adapter dispatches events in the actual service worker. They are JavaScript events with `isTrusted` false. Sites that require trusted events, legacy `aesgcm`, proprietary sender endpoints, rich notification actions or complete native notification APIs may behave differently. A click can open a same-origin URL but does not return a live `WindowClient`. The separate **Notify after closing tabs** option remains available for page-based notifications. Kudium skips that fallback for origins with a current push subscription.

Subscriptions last 90 days. The service accepts up to 128 subscriptions per receiver, 100 queued messages per subscription, 4 KiB per encrypted request and a maximum TTL of 28 days. A new message with the same topic replaces the pending one. Zero TTL requires an active receiver and allows a five-second delivery window. Acknowledged messages are deleted. Expired records are excluded from delivery and cleaned up on startup and every 15 minutes.

## Rollout

1. In `apps/web`, install the locked dependencies, run `bun run db:migrate` against the deployment database and deploy the service with migration `0017_web_push`. The public HTTPS origin must match the VAPID audience. No shared application signing key is needed.
2. Forward POST and DELETE under `/v1/push/` with the original authorization, TTL, topic, content encoding and raw body. Allow 25-second inbox requests. Start with one service process for immediate wake-ups. Additional replicas share queued messages but wake-ups and rate limits are process-local. A receiver on another replica may wait until its next poll and miss a zero-TTL push. Apply edge throttling with real client addresses when using a reverse proxy.
3. Verify subscription, actual signed delivery with all site tabs closed, notification click and revocation against the deployed service before shipping the corresponding desktop build. Publishing an installer and deploying the backend are separate operations.

## Local checks

Use a disposable PostgreSQL database and set `TEST_DATABASE_URL` explicitly. Both checks apply migrations. From `apps/web`, run `bun test test/web-push.test.ts` and `bun scripts/test-web-push.ts`. The second check requires the browser dependencies and a macOS Electron runtime that can write to Notification Center. Set `KUDIUM_WEB_PUSH_ELECTRON` to a disposable signed Electron executable if necessary.

The test starts a loopback service, uses a temporary profile, runs Electron through the background wrapper and sends encrypted requests with the independent `web-push` library. It checks a cold start with zero pages and workers, delivery while running, macOS notification history, a simulated click, sender rejection, group lock and permission revocation. It removes its test alerts and profile. It does not verify macOS banner visibility, a physical click or delivery from third-party production sites.
