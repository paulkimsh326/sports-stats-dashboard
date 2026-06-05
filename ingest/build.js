#!/usr/bin/env node
/* ============================================================================
 * BUILD — orchestrates ingestion: fetch → normalize → validate → write JSON.
 * Run: `npm run build`  (or `node build.js nfl` / `node build.js nba`)
 * Writes ../data/{nfl,nba,meta}.json. Fails loudly on validation errors so a
 * broken upstream field never ships as a half-empty snapshot.
 * ========================================================================== */
import { writeFile, mkdir } from "node:fs/promises";
import { OUTPUT_DIR } from "./config.js";
import { validateSnapshot } from "../schema/models.js";
import { fetchEspnTeams } from "./sources/espn.js";
import { fetchNflTeamEpa, fetchNflPlayerStats } from "./sources/nflverse.js";
import { fetchNbaTeamStats, fetchNbaPlayerStats } from "./sources/nbaStats.js";
import { buildNfl, buildNba } from "./normalize.js";

async function buildNflSnapshot() {
  console.log("→ NFL: ESPN identity + nflverse EPA/Success Rate…");
  const [espn, epa, players] = await Promise.all([
    fetchEspnTeams("nfl"),
    fetchNflTeamEpa(),
    fetchNflPlayerStats(),
  ]);
  return buildNfl(espn, epa, players);
}

async function buildNbaSnapshot() {
  console.log("→ NBA: ESPN identity + stats.nba.com advanced ratings…");
  const [espn, teamStats, players] = await Promise.all([
    fetchEspnTeams("nba"),
    fetchNbaTeamStats(),
    fetchNbaPlayerStats(),
  ]);
  return buildNba(espn, teamStats, players);
}

async function write(name, obj) {
  await mkdir(OUTPUT_DIR, { recursive: true });
  await writeFile(`${OUTPUT_DIR}${name}.json`, JSON.stringify(obj, null, 2));
  console.log(`  ✓ wrote data/${name}.json`);
}

function check(snapshot) {
  const errors = validateSnapshot(snapshot);
  if (errors.length) {
    console.error(`✗ validation failed for ${snapshot?.meta?.league}:`);
    errors.slice(0, 25).forEach((e) => console.error("   - " + e));
    if (errors.length > 25) console.error(`   …and ${errors.length - 25} more`);
    throw new Error("snapshot validation failed");
  }
}

async function main() {
  const only = process.argv[2]; // optional: "nfl" | "nba"
  const snapshots = {};

  if (!only || only === "nfl") snapshots.nfl = await buildNflSnapshot();
  if (!only || only === "nba") snapshots.nba = await buildNbaSnapshot();

  for (const [league, snap] of Object.entries(snapshots)) {
    check(snap);
    await write(league, snap);
  }

  await write("meta", {
    generatedAt: new Date().toISOString(),
    leagues: Object.fromEntries(
      Object.entries(snapshots).map(([lg, s]) => [
        lg, { season: s.meta.season, teams: s.teams.length, players: s.players.length, sources: s.meta.sources },
      ])
    ),
  });

  console.log("✓ done");
}

main().catch((err) => {
  console.error("\n✗ build failed:", err.message);
  process.exit(1);
});
