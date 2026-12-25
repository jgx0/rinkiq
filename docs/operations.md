# Operating RinkIQ

## Environments and access

| Environment | Worker and D1 names | Host |
| --- | --- | --- |
| Development | rinkiq-local | 127.0.0.1:5173 |
| Staging | rinkiq-staging | rinkiq-staging.jacobg.co |
| Production | rinkiq-production | rinkiq.jacobg.co |

The sign-in page and PWA shell load directly. Unauthenticated requests for /api/me, team resources and live connections must return 401. Keep workers.dev and preview URLs disabled. RinkIQ handles all authentication. The application does not use Cloudflare Access, identity headers or emailed codes.

Use Settings → Staff access to assign roles by username. Existing accounts immediately gain the selected team's permission. For new accounts, copy the 24-hour, single-use setup link and share it privately with the intended person. Reassigning a pending username replaces the link. Removing a member revokes access to that team. It does not delete their account or affect other teams. Avoid reusing the same credentials across staging and production.

Passwords are 15–256 characters. PasswordGate uses scrypt with N=32768, r=8 and p=3, a random 16-byte salt and constant-time verification. The sign-in binding allows 12 attempts per IP per minute per location. PasswordGate blocks repeated guesses after eight failures in five minutes. Only digests of setup tokens and session cookies enter D1. Each remote session uses a Secure, HttpOnly, SameSite=Strict host cookie with an absolute seven-day expiry. Change password in Settings to retire all previous sessions. Sign out online before transferring devices. The offline copy is device-local until removed. Remote revocation cannot erase data from an offline device.

### Initial provisioning and recovery

The first operator must have private D1 management permission. Bind the username to the existing users.id to preserve team and event ownership. On a new, empty deployment, create the first user in D1 with a unique ID and an internal contact value for the legacy email column. The authentication flow only uses usernames. There is no first-visitor claim endpoint.

For operator-assisted recovery, independently confirm the person's identity and environment. Generate a fresh 32-byte random token locally, represented in lowercase hex. Store the SHA-256 hex digest of that **hex string** in credentials.setup_hash, with setup_until set to a short expiry in Unix seconds. On reset, null password_hash, increment version, and revoke that user's sessions. Only reset the confirmed account. Only the raw single-use link should reach the intended person, using the form `https://<host>/#setup=<token>&user=<username>`. The fragment is cleared before the app submits the password. Keep raw tokens out of logs and Git. The initial operator setup files expire in 48 hours. Once activated, access is by username and password.

| Role | Additional privileges over the preceding role |
| --- | --- |
| Viewer | Read team data, review games, download selected data |
| Statistician | Record and edit games, clock, events, bookmarks and versions |
| Coach | Manage the roster, units, tactical board, notes and videos |
| Administrator | Edit team details and seasons, view staff |
| Owner | Preauthorize staff, change or remove staff roles |

## PWA preview

Run after the local migration and optional seed. The preview uses the same local UUID across rebuilds. Use a modern browser with IndexedDB and Web Locks enabled.

```sh
export D1_ID="$(cat .cloudflare/local-id)"
npm run build
npx vite preview --host 127.0.0.1 --mode localdev
```

Load the tracker online first. Install from the browser's install or Add to Home Screen action. The service worker caches the shell and hashed assets only. Team snapshots and pending actions are in IndexedDB. Authenticated API data must never enter public caches. On session expiry, reconnect and sign in to the same account in the same browser profile before resuming. Avoid clearing browser data with pending changes. An offline tab cannot receive another device's clock corrections until reconnection.

## Deployment

Use Node 24+, npm ci and the pinned [Cloudflare CLI](https://developers.cloudflare.com/cf/). Use cf auth login or scoped API credentials. Do not commit personal settings. Check existing Workers, databases, DNS and custom domains before attaching any hostname. For a new installation, create a D1 database per environment with cf d1 create. Reuse the existing RinkIQ databases for updates. Store the UUID outside the repository.

Set these separately for each release environment.

| Name | Value |
| --- | --- |
| CLOUDFLARE_ACCOUNT_ID | Target account identifier for CLI and backup tools |
| CLOUDFLARE_API_TOKEN | Restricted deployment credential for Workers, D1 and required domain permissions. Use a separate D1-only token for backups. |
| D1_ID | Environment-specific D1 UUID |
| R2_BUCKET | Optional private bucket name, omitted by default |
| STREAM_APPROVED | Set to yes only after separate cost approval |
| STREAM_ACCOUNT, STREAM_TOKEN | Optional runtime Worker secrets for Stream account and a limited Stream token |

Use staging first. These commands run in a shell with the matching variables already set. Inspect the deployment plan. Stop if another service owns the hostname.

```sh
npm ci
npm run verify
npx cf d1 migrations apply "$D1_ID" --mode staging
npx cf deploy --mode staging --no-provision
```

Verify anonymous API rejection, activation, successful sign-in, and logout. Test creation, offline tracking, clock corrections and replay using synthetic records in staging. Check logs, database counts and the latest deployment. For production use the same reviewed commit, replace the environment variables with production settings, and repeat the migration and deployment with --mode production. Both GameRoom and PasswordGate declare SQLite storage. The CLI handles creation. Preserve their class identities in subsequent versions. Never run the local demo loader remotely.

GitHub Actions runs validation on main and pull requests. Manual deployments require matching staging and production GitHub environments with the secrets above. Configure production reviewers and require the verified staging commit SHA as the production input. No deploy credential is stored in source. The initial deployment used the connected Cloudflare account's API for the built Worker and its static assets.

## Backup and rollback

Keep exports on an encrypted private device with appropriate access controls. Do not attach them to public repository issues or CI output. The operator scripts use the [D1 export](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/export/) and [import](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/import/) APIs, separate from the app's team datasets. Both may block queries. Use a maintenance window.

1. Pause writers, sync devices and record the active Worker version, D1 bookmark and row counts. With the three Cloudflare/D1 variables set, run `npm run backup`. It streams SQL into an ignored private/ file with restricted permissions. Move it to approved secure storage. Back up optional R2 objects separately. Never assume a D1 restore recovers video bytes.
2. For a restore drill provision an empty D1 target and set RESTORE_D1_ID to its distinct ID. Use `npm run restore -- backup-123456789.sql` with the actual filename inside private/. Use only a trusted database export. Verify counts, foreign keys, membership boundaries, a sample game and the latest revisions before considering a binding change. Invalidate restored sessions and pending setup links before any cutover to avoid restoring revoked access. Do not point production to it automatically.
3. For code-only rollback use Workers deployments to roll back to the recorded compatible Worker version. Confirm the database schema still supports it. If a Durable Object migration prevents rollback, deploy a compatible forward fix. Code rollback leaves D1 unchanged.
4. Database rollback is a separate maintenance decision. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) retains 7 days on Free and 30 days on Paid at the time of review. Select the correct database and pre-incident bookmark. Capture a current export before any in-place restore. Reconcile changes after the chosen point. Clear stale local snapshots only after preserving outstanding drafts. A restored sequence may precede browser checkpoints.

## Operations and limits

Monitor Workers metrics for CPU time, errors and requests. Inspect D1 Insights for read/write counts and slow queries, Durable Objects for duration and request volume, and optional R2/Stream usage in their respective dashboards. Observability samples 10% with query strings redacted. Avoid logging request bodies, private data or credentials. Recheck the [resource plan](architecture.md) before scaling. A season export reads each selected game in 200-revision pages. Large team metadata and season-wide analyses are currently foreground operations. CSV input is limited to 1,000 rows and 2 MB. Roster and schedule batches commit 15 rows at a time. Validate completed batches before retrying an interrupted import.

R2 and Stream are disabled in both initial deployments. Private file endpoints require membership, serve only scoped keys and cap uploads at 8 MiB. Stream uses direct tus uploads, short-lived URLs and signed playback. The optional hosted path needs a live service test before use. Use local or approved HTTPS recordings for detailed tagging. Time stepping uses the selected frame-rate estimate and native browser seeking. Video bookmarks and game time offsets are game-scoped. Do not store public links to private footage.
