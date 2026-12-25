# Data and statistical conventions

## Event schema

Each CSV row represents a current event. Import uses the selected game and generates new operation metadata. JSON additionally preserves the current filter, games, sample quality, metric operands and model. Use D1 backup for full history.

| Field | Meaning |
| --- | --- |
| id | Client event ID, unique per team and game. Keep it stable on edits. |
| team, game | Owning team and game IDs. The API derives these from the authorized route. |
| op, rev, seq | Unique mutation ID, event revision starting at one, database-wide ascending server sequence. Gaps between two events in a game are normal. |
| user, created | Opaque recording user ID and commit time in Unix milliseconds. |
| period, clock | One-based period and whole remaining seconds. One optional overtime period. |
| type | Shot, Goal, Save, Faceoff, Penalty, Miss, Block, Takeaway, Giveaway, Entry, Exit, Chance, Rebound, Pass, Shift on, Shift off, Observation or Possession. |
| side | us or them. Shot events including Save refer to the shooting side. Faceoff result is from the selected side's perspective. |
| player, helpers, ice | Nullable primary roster ID, up to two assisting IDs, array of tracked on-ice IDs. Empty ice means unknown. |
| goalie | Optional roster ID for a Save against an opposing shot. A tagged save credits that goalie once and leaves the shooting side unchanged. |
| xy, to | Nullable normalized [x,y] and pass endpoint. Attacker goes right. Rotate both axes by 180° on a change of ends. Top left is [0,0]. |
| strength | Personnel from our perspective, e.g. 5v4 or 4v5. |
| result | Won/Lost, Controlled/Dump/Failed or Complete/Incomplete. |
| shot, rush, rebound, movement | Optional shot type and context flags. Missing context contributes no modifier. |
| text, minutes, seconds | Optional observation, assessed penalty minutes and absolute video time. |
| removed | Tombstone. Undo and redo write new revisions. |
| model, xg | Version and estimated probability for located unblocked shots. |

Array fields use JSON within properly quoted CSV cells. Import into the correct roster using stable player IDs. Spreadsheet exports neutralize leading formula characters. Use JSON for exact strings. For schedules use rival,date,home,kind,minutes,periods,ot,official. Dates are YYYY-MM-DD. Home is true or false, kind is Regular season, Exhibition, Preseason or Playoff. Official is optional, e.g. 3-2. Roster columns are name,number,pos,hand. Positions are C, LW, RW, F, D, G. Hands are L, R, Unknown.

## Counts and rates

All totals count observed events only. Missing locations do not contribute to spatial charts. No rate is inferred from a zero denominator. A tracked zero measures logged events, not proof of complete observation. Check the sample counts before interpreting an absence. Game selection uses the active season. Season record counts tracked finals with observations. W, L and T compare goals for and against. Official scores are separate. GP counts distinct games with a player's action, assist or on-ice observation.

- Goals count Goal. Assists count named helpers on goals. Points = goals + assists. SOG = Goal + Shot + Save. Log one record per attempt. Shooting percentage = 100 × goals / SOG. Saves = opposition SOG − goals allowed. Save percentage = 100 × saves / opposition SOG. Team GAA = goals allowed × 3,600 / elapsed playing seconds. Team goalie totals are not individual goalie assignments.
- PIM sums recorded penalty minutes. Faceoff percentage = 100 × wins / (wins + losses). CF counts SOG, misses and blocks. FF excludes blocks. CA and FA are the opponent's counts. Share of shots, Corsi, Fenwick, chances or xG = 100 × for / (for + against). Per-60 rates multiply a count by 3,600 and divide by observed game or player seconds. Arbitrary event filters suppress game exposure rates.
- A chance is an explicit Chance or an unblocked attempt within 35 ft and 60° of goal center. High danger restricts the latter to 20 ft and 45°. Rush and rebound chances require their respective flags. Avoid entering a separate Chance for a shot already classified. The sample warning uses 30 attempts as a display threshold.
- Entries and exits classify carries, uncontrolled dumps and failures. Success = 100 × non-failures / classified attempts. An entry follow-up counts the first own SOG within 10 playing seconds in the same period, before another entry, exit, giveaway or faceoff. Possession intervals close on the next explicit Possession marker within the same period.
- PPG and short-handed goals compare skater counts at the goal. PP% estimates 100 × PPG / opposing two-minute penalties. PK% is 100 minus the opposing rate. Missing opportunities or more conversions than penalties suppress the estimate. Coincidentals, majors, empty nets and overlapping penalties need manual review.
- A shift spans Shift on to Shift off in elapsed playing time. TOI sums spans. Count is starts, average is TOI / count, rest spans the previous end to next start. Strength uses the latest observation until the next. Overlapping starts, unmatched ends and open final shifts invalidate individual totals. Live open shifts use the clock. Plus-minus adds own goals and subtracts opposing goals except when the scoring side had extra skaters. On-ice differentials use the same intervals. Unit performance requires every member to appear in the event's ice list. Missing shifts can remain undetectable.

## Expected goals

baseline-1 is hand-set, with no training dataset and no scientific validation. It uses a 200 × 85 ft reference even if the visualization is stretched. For normalized x,y let dx = 200 × (0.945 − x), dy = 85 × abs(y − 0.5). Distance is hypot(dx,dy). Angle is atan2(dy,dx) in degrees. Power is +1, 0 or −1 from the shooter's perspective.

```text
z = -0.8 - 0.048 × distance - 0.014 × angle + 0.24 × power
    + 0.28 × rush + 0.67 × rebound + 0.32 × movement
    + 0.25 × tip - 0.10 × slap
p = 1 / (1 + exp(-z))
```

xGF and xGA sum p for each side. A missing unblocked location suppresses that side's aggregate. The progression chart explicitly displays only located attempts. xG differential = xGF − xGA. Goals above expected = goals − xGF. Goals saved above expected = xGA − opponent goals. Research groups probabilities into bins and compares mean predictions with observed goal rates. This is descriptive. Fit and evaluate future versions on separate, authorized samples by age and competition level. Preserve the coefficients, version, event cutoff and feature definitions. Game versions freeze an event cutoff and filters. They do not freeze later roster edits.

## Automatic highlights

The dashboard and unfiltered analytics report use the same recorded events. Game highlights show the latest five to ten shots on goal once at least five are available. The period comparison uses the largest absolute difference between shots for and against among periods with shots. High-danger counts use located unblocked attempts and show their coverage. Point leaders receive one point per credited goal or assist. Highlights show up to four available findings.

Season shot share compares the most recent completed games against the immediately preceding group of equal size, up to three games per group. Games without observed shots and unfinished games are excluded from this comparison. Other season totals include live observations. Recorded data may be incomplete.

The review list identifies missing locations on unblocked attempts and missing skaters on team shots, misses, goals and faceoffs. An official score discrepancy is reported separately for completed games with tracked events. None of these checks fills in unobserved plays.
