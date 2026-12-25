# RinkIQ architecture and release plan

## Request path

Workers Static Assets serves a public React/Vite sign-in shell. Every private API request, including a WebSocket upgrade, requires a valid host-only session cookie. Hono validates the opaque token against the session digest, expiry and credential version in D1 before resolving team permissions. A separate SQLite-backed PasswordGate object performs scrypt verification, serializes password changes and tracks per-account failures. Cloudflare limits sign-in attempts by IP. Each signed-in user has a separate request allowance for live event and clock writes so reads cannot interrupt capture. On a temporary rate limit the game queues changes locally and retries automatically. The browser never receives the verifier. Sign-in uses no external identity provider.

Each game maps to a single SQLite-backed GameRoom export. HTTPS mutations enter the room after the same membership checks as socket upgrades. The room serializes changes, rejects stale base revisions and notifies hibernating sockets after D1 commits. Reconnection uses a cursor into durable revision history. The clock is a remaining duration anchored to server time. No per-second server tick is needed.

## Ownership and durability

Users can join multiple teams. Teams own memberships, seasons, players and opponents. Rosters associate players with seasons. Games belong to a season and reference an opponent. Child records carry team IDs and composite keys. Event revisions include an operation ID, actor, sequence and immutable event snapshot. Current events are a projection. Corrections and undo append new revisions. The browser retains a per-user checkpoint, cached roster, game state and ordered IndexedDB outbox. A client retry must reuse its operation ID. Missing observations stay unknown.

## Resource budget

Use one Worker, one D1 database and the GameRoom and PasswordGate classes per environment. Keep separate staging and production data. Use static assets for fonts, icons and scripts. Measure rows read/written and CPU per game before scaling. As checked against the linked price sheets, the free targets are 100,000 dynamic Worker requests per day and 10 ms CPU per invocation, 5 million D1 rows read and 100,000 written daily, and 100,000 Durable Object requests daily subject to duration and storage limits. These are ceilings, not a capacity guarantee.

Private R2 is optional. Standard storage has a free allowance with usage charges beyond it. Stream costs $5 per 1,000 stored minutes per month plus $1 per 1,000 delivered minutes. Require separate approval before activating either. Keep imports bounded and resumable in the foreground. Introduce Queues only if jobs require unattended execution. Never depend on a separate server for live play.

## Delivery gates

1. Establish Cloudflare config, migrations, identity, role checks and a responsive shell. Check the config with a real build and local D1.
2. Exercise team and game creation, rink placement, roster import, recording and browser persistence using synthetic fixtures.
3. Verify simultaneous writers, stale edits, clock recovery, offline replay, cursor pagination and WebSocket reconnect.
4. Test shot denominators, location handling, model versioning, player and season views with incomplete samples.
5. Verify line changes, shift boundaries, tactical diagrams and coaching notes.
6. Inspect video timing, research exports, printed reports and restore procedures.
7. Require passing checks and an authenticated staging smoke test before production. Review billing, tenant boundaries and rollback separately.

## Cloudflare references

- [CLI](https://developers.cloudflare.com/cf/) and [Vite integration](https://developers.cloudflare.com/workers/vite-plugin/)
- [SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/) and [Workers crypto](https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/)
- [D1 atomic batches](https://developers.cloudflare.com/d1/worker-api/d1-database/) and [hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)
- [Worker limits and pricing](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [R2](https://developers.cloudflare.com/r2/pricing/) and [Stream](https://developers.cloudflare.com/stream/pricing/)
