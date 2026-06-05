# data/ — normalized JSON snapshots

This directory holds the **real-data snapshots** the dashboard reads at runtime:

- `nfl.json` — NFL `LeagueSnapshot`
- `nba.json` — NBA `LeagueSnapshot`
- `meta.json` — build summary (counts, sources, timestamp)

**These files do not exist until you run the ingestion.** There is no committed
sample/mock data by design — the dashboard shows an empty/“run ingestion” state
until real snapshots are generated.

## Generate them

```bash
cd ingest
npm install      # no deps required, but initializes the workspace
npm run build    # writes ../data/nfl.json, ../data/nba.json, ../data/meta.json
# or individually:
npm run build:nfl
npm run build:nba
```

Schema/shape is defined and validated by `../schema/models.js`.
Refresh on a schedule with cron, e.g. nightly in season:

```
0 6 * * *  cd /path/to/ingest && npm run build >> ingest.log 2>&1
```
