# Sports Stats Dashboard — Architecture

Real data only. No mock/sample data anywhere in the codebase. The browser dashboard
renders from **normalized JSON snapshots** produced by an offline **ingestion layer**
that pulls from free, authoritative sources.

```
┌──────────────────────────────────────────────────────────────────────────┐
│  SOURCES (free)                                                            │
│                                                                            │
│  NFL: nflverse / nflfastR  (EPA, Success Rate, team & player stats)        │
│  NBA: stats.nba.com        (ORtg, DRtg, Net Rtg, Pace, advanced, players)  │
│  Both: ESPN hidden API     (team identity: logos, colors, abbr, standings) │
└───────────────┬────────────────────────────────────────────────────────────┘
                │  ingest/  (Node — run locally or on a cron)
                │  fetch → parse → aggregate → NORMALIZE → validate
                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│  data/   normalized JSON snapshots (the contract)                          │
│    nfl.json   nba.json   nba-games.json   meta.json                        │
└───────────────┬────────────────────────────────────────────────────────────┘
                │  fetch('./data/nfl.json')   (static, no backend at runtime)
                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│  sports-dashboard.html   (DataService → views: League view + Team pages)   │
│  loading / error / empty states until snapshots exist                      │
└──────────────────────────────────────────────────────────────────────────┘
```

## Why this shape

A browser-only app **cannot** satisfy the requirements for free:

| Requirement | Real free source | Browser-direct? | Why not |
|---|---|---|---|
| NBA ORtg/DRtg/Net/Pace | `stats.nba.com` | ❌ | No CORS headers; requires custom request headers |
| NFL EPA / Success Rate | nflverse play-by-play | ❌ | Bulk CSV/Parquet (tens of MB); must be aggregated |
| Team identity / logos / standings | ESPN hidden API | ✅ | CORS-friendly, but no EPA/advanced ratings |

So the heavy lifting (CORS-blocked calls, bulk aggregation) happens **once** in the
ingestion layer, which emits small, fast, normalized JSON. The dashboard stays a
single static file with zero runtime dependencies.

## Recommended sources (what to use, and for what)

### NFL
1. **nflverse / nflfastR** — PRIMARY. The authoritative free source for **EPA** and
   **Success Rate**. Play-by-play (1999→present, updated nightly in season) and
   precomputed player/team stat releases, published as CSV/Parquet on GitHub releases
   and fetchable by URL.
   - Play-by-play: `…/nflverse-data/releases/download/pbp/play_by_play_<season>.csv`
   - Player stats: `…/nflverse-data/releases/download/player_stats/…`
   - We aggregate PBP by `posteam` (offense) and `defteam` (defense) to derive
     team EPA/play, Success Rate, and the offensive/defensive **rankings**.
   - License: data is free/open; credit nflverse.
2. **ESPN hidden API** — team identity (abbr, location, colors, logos) + standings
   (W-L, streak) to build the team spine and team pages. No key, CORS-friendly.

### NBA
1. **stats.nba.com** (official, undocumented) — PRIMARY for advanced ratings.
   `leaguedashteamstats?MeasureType=Advanced` → **OFF_RATING, DEF_RATING, NET_RATING,
   PACE, TS_PCT** and offensive/defensive ranks; `MeasureType=Base` → PPG / OPP PPG.
   `leaguedashplayerstats` → player stats. Requires headers (Referer/User-Agent/
   x-nba-stats-*) → must run server-side (our ingestion).
2. **ESPN hidden API** — team identity (logos, colors, abbr) + standings, same as NFL.
3. **ESPN scoreboard** — PRIMARY for NBA games, including schedule, live/final
   scores, playoff/finals notes, and series summaries when available. The local
   command `node ingest/build.js nba-games` writes `data/nba-games.json`.
4. **balldontlie** — OPTIONAL fallback. Free tier is teams/players/games only;
   advanced stats, season averages, and standings are **paid** ($9.99–$39.99/mo),
   so it is NOT used for the advanced requirements. Listed only as an alternate
   identity/roster source if `stats.nba.com` changes.

## The normalized contract (`schema/models.js`)

Every source is mapped to ONE shape so the frontend never knows where data came from.

```
LeagueSnapshot {
  meta:    { league, season, generatedAt, sources[] }
  teams:   Team[]
  players: Player[]
}
Team {
  id, name, location, abbr, color, altColor, logo, conference, division,
  record:   { w, l, t?, pct, streak },
  offense:  { …league-specific…, rank }        // includes EPA / ORtg etc.
  defense:  { …league-specific…, rank },
  advanced: { …league-specific… },             // Net Rtg / Net EPA, Pace, TS%, TO diff
  personalKey                                   // stable id for the editable column
}
Player {
  id, name, teamId, position,
  stats: { …league-specific flat map… }
}
```

League-specific stat keys are declared in `schema/models.js` (`STAT_FIELDS`) and the
frontend's column config reads from the same key names — add a stat in one place.

## Ingestion layer (`ingest/`)

```
ingest/
  package.json        # type:module; `npm run build` → writes data/*.json
  config.js           # seasons, endpoint URLs, request headers (single source of truth)
  lib/http.js         # fetch with retry/backoff + required headers
  lib/csv.js          # dependency-free CSV → objects
  sources/
    espn.js           # team identity + standings (NFL & NBA)
    nbaStats.js       # stats.nba.com advanced + base + players
    nbaGames.js       # ESPN scoreboard → schedule, live/final scores, series
    nflverse.js       # PBP + player stats CSV loader
  normalize.js        # source rows → Team[]/Player[]; computes EPA, success rate, ranks
  build.js            # orchestrates: fetch → normalize → validate → write data/*.json
```

Run: `cd ingest && npm install && npm run build` (writes `../data/nfl.json`,
`../data/nba.json`, `../data/meta.json`). For playoff/finals score updates, run
`node ingest/build.js nba-games` from the project root; it writes
`data/nba-games.json` without requiring manual score edits. Schedule that command
with cron, launchd, GitHub Actions, or a small server job during game windows.

### Field-mapping verification
Live API field names (nflverse release filenames, stats.nba.com column order) drift.
Every mapping lives in `config.js` / `normalize.js` and is validated against
`schema/models.js` at build time — a missing/renamed field fails the build loudly
instead of silently producing partial data.

## Frontend (`sports-dashboard.html`)

- `DataService.load(league)` → `fetch('./data/<league>.json')`, validates `meta`,
  returns the snapshot. No data baked in.
- **States:** loading spinner → error (with “run the ingestion” hint) → empty →
  populated.
- **Views:** League view (cards + basic/advanced tables, search/sort/filter, editable
  personal column) and **Team pages** (deep view: identity header, full team stat
  blocks, offense/defense ranks, and that team's player table).
- **Personal column** (NFL rank / NBA tier) persists in `localStorage`, keyed by the
  stable `team.id`, independent of data refreshes.

## Adding a new source later
Implement a `sources/<name>.js` that returns rows, map it in `normalize.js`, and add
its URL/headers to `config.js`. The contract and the entire frontend stay unchanged.
```
