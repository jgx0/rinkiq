# RinkIQ

Private hockey tracking, scouting and analysis on Cloudflare. A React and TypeScript PWA talks to a single Hono Worker. D1 stores the authoritative records, and a SQLite-backed GameRoom coordinates each game. No production Node process is required.

## Account access

Sign in with your RinkIQ username and password. The first time, open the private setup link from your team owner and choose a password with at least 15 characters. There is no public registration. Change your password in Settings. Staging and production accounts are independent. See [Operations](docs/operations.md) for invitation and recovery details.

## Run locally

Use Node 24 or newer and npm. Install a local Chrome browser for the end-to-end test.

```sh
npm ci
npm run migrate
npm run seed
npm run dev
```

Open [the local tracker](http://127.0.0.1:5173). The optional seed adds a clearly marked fictional 13-game season. Skip it to start empty. The CLI uses a generated, ignored local database UUID. Sign in as `manager` using the randomly generated development password in `.cloudflare/local-password`. This local fixture is separate from remote accounts. Keep real student records off this development server.

- Run `npm run verify` for strict type checking, tests in Node and Miniflare, and the Vite build.
- Run `npm run browser` after migration and seeding to exercise the built service worker in headless Chrome. It records a synthetic shot and undoes it, so use a disposable synthetic season. It also prints a season PDF in memory and checks each page at three widths.
- To exercise the installable build manually, run the commands under **PWA preview** in [Operations](docs/operations.md).

## At the rink

1. Create a team. Add players in Roster or import a CSV. Create units in Lines and pairings. Schedule a game in Games.
2. Open the game while online. Check Synced, select a responsibility for each device and verify the roster before leaving connectivity. Only use private, trusted devices.
3. Start or pause with Space. Select the clock digits to correct the time, change period or end the game. Pick a team and player, tap a location, then choose an event. Save records a stopped opposition attempt. Record a shot or the corresponding save once. Shots on goal include goals.
4. Select a timeline entry for details, corrections and optional shot attributes. Use Ctrl/Cmd + Z to undo and add Shift to redo. Shots, goals, saves, faceoffs and penalties use S, G, V, F and P. Use the switch-ends control when changing direction. The team attacks right by default.
5. In Shifts, tap individual players or named units. Tap active units again to end them. End outstanding shifts before finalizing. Correct shift boundaries in the timeline.
6. Use Dashboard for a game or season report. Choose Print / PDF, then Save as PDF. Research exports CSV for Python/R and JSON for replay. Use Coaching to save notes and tactics. Video selection stays on the device unless you choose a configured remote source.

Open Synced to inspect device assignments, last synchronization and pending changes. An active page retries on network return and focus. Reopen each game that has pending work before clearing the device. A stale correction is retained for review. Discard the conflicting draft only after noting its contents, then apply the correction to the current revision.

## More information

- [Architecture and release plan](docs/architecture.md)
- [Formulas, data limitations and event schema](docs/statistics.md)
- [Deployment, access, backup and rollback](docs/operations.md)

The expected-goals model is a reproducible, unvalidated heuristic. RinkIQ produces independently tracked records. Official league results can be entered separately. Optional R2 and Stream services require separate configuration and cost approval.
