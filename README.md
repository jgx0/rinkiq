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

## Import before the game

- In **Roster → Import**, paste a public roster link and select **Read roster**, paste the visible player list or choose a CSV, TSV, text or HTML file. Public links support NJ.com, MaxPreps, Elite Prospects and other [listed sports sites](src/api/roster.ts). Sites that require login, block automated requests or render only in JavaScript may require copy and paste. Include the headings when possible.
- Review jersey numbers, names, positions and shooting hands. Missing positions and hands can stay unknown. Fix missing or conflicting numbers or choose **Skip flagged**. Existing names in this season are skipped. An unambiguous name match to an earlier season reuses that player and hand unless you choose **Use new record**. Check the selected team and season before importing. The preview is limited to 200 distinct player rows and 2 MB.
- In **Games → Import**, paste or upload a schedule with headings such as Date, Opponent and Home/Away. Use YYYY-MM-DD or M/D/YYYY. An opponent beginning with @ or vs also works. Check the preview for the default period settings. Official scores are team first.
- In **Research → Import**, paste a table with headings such as Period, Time, Team, Event and Player. Time is remaining in seconds or mm:ss. Use us/them or the team names. A jersey number, unique name or player ID resolves the skater. Provide distinct IDs for otherwise identical events. Strength defaults to 5v5. Coordinates are normalized from 0 to 1 with the shooting side attacking right. For a save the team is the side taking the shot.

## At the rink

1. Open the game while online. Check the last sync and device assignment by tapping **Online**. Use a trusted device. Regular saves run in the background. **Offline** and **Review** open recovery details. Reopen games with pending work before clearing the device.
2. Phones start in **Quick**. Tap once on the live rink for a shot on goal, or twice near the same spot within 350 ms for a goal. The second tap updates the first play, keeping the original time and location. Tap a jersey before or after an action. The goalie’s save is inferred from a non-scoring shot, so only enter the attempt once.
   - The play saves immediately. For six seconds the jersey prompt shows who to credit. For a goal, tap the scorer and up to two assists in order. Each tap starts another six seconds. **Save** lets you tag the goalie. Tap **Next** or press Escape to skip a credit and pick a player for the next play. A new action also moves on immediately.
   - Quick mode shows a number grid for rosters of six or more. Outlined numbers are on the ice. Switch between numbers and names with the grid or list button.
   - **Auto team** credits the team attacking the tapped half. The arrows below the rink show the current ends. At the center line the selected team wins the tie. A selected skater is never credited for an opposing attempt.
   - **Use team** follows the team buttons even for a shot from the defensive half. **Mark only** restores location-first input for all events. These choices persist on the device.
   - Hold for a moment or Shift-click to place a marker for another event such as a miss or block. Choose an event button to save it. Buttons also work without a location. The live rink is read-only while viewing a different period or a finished game.
3. Tap the latest goal to credit a scorer and assists, or any other recent play to correct its details. Undo and redo are beside the latest play. Open **Timeline** for older events. The mode selector remembers separate phone and desktop preferences.
4. Desktop starts in **Advanced**. Type `S19` or `19S` for a shot by #19. When #1 and #19 both play, press Enter after 1 or pause briefly to credit #1. Use S for shot, G for goal, V for save, W or L for faceoff, P for penalty and E or X for entry or exit. Use [ and ] to select teams and Escape to clear a player and location. Ctrl/Cmd + Z undoes the latest event. Add Shift to redo.
5. **Auto clock** starts on faceoffs and pauses on goals and penalties recorded during live capture. Tap the clock digits to disable this on a device, correct time, change periods or finish. Space starts or pauses manually. Importing, editing and undoing plays leave the clock alone. Attack direction alternates by period. Switch ends overrides the starting direction for that game on this device. In **Shifts**, tap players or named units to start or end shifts. End outstanding shifts before finalizing.
6. In **Dashboard**, review game highlights or season trends and follow the review list to fill in missing observations. Use **Print / PDF** for reports or **Research** for CSV and JSON exports. Add coaching notes and tactics in **Coaching**. Video stays on the device unless a configured remote source is selected.

The app retries on network return and focus. A stale correction stays queued for review. Keep a copy of a conflicting draft before discarding it and applying the correction to the current revision.

## More information

- [Architecture and release plan](docs/architecture.md)
- [Formulas, data limitations and event schema](docs/statistics.md)
- [Deployment, access, backup and rollback](docs/operations.md)

The expected-goals model is a reproducible, unvalidated heuristic. RinkIQ produces independently tracked records. Official league results can be entered separately. Optional R2 and Stream services require separate configuration and cost approval.
