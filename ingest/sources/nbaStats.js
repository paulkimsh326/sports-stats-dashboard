/* stats.nba.com adapter — advanced ratings (ORtg/DRtg/Net/Pace/TS%), base scoring,
 * opponent scoring, and player stats. Requires the headers in config.NBA_STATS.
 * Response shape: { resultSets:[{ headers:[...], rowSet:[[...]] }] }. */
import { getJson } from "../lib/http.js";
import { NBA_STATS, SEASONS } from "../config.js";

function buildUrl(endpoint, overrides) {
  const params = { ...NBA_STATS.commonParams, Season: SEASONS.nba, ...overrides };
  const qs = new URLSearchParams(params).toString();
  return `${NBA_STATS.base}/${endpoint}?${qs}`;
}

/** Turn a resultSet into array of objects keyed by its headers. */
function rowsToObjects(json, setIndex = 0) {
  const set = json?.resultSets?.[setIndex];
  if (!set) throw new Error("stats.nba.com: unexpected response (no resultSets)");
  return set.rowSet.map((row) => {
    const obj = {};
    set.headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
}

export async function fetchNbaTeamStats() {
  const [advanced, base, opponent] = await Promise.all([
    getJson(buildUrl(NBA_STATS.endpoints.teamAdvanced, { MeasureType: "Advanced" }), NBA_STATS.headers),
    getJson(buildUrl(NBA_STATS.endpoints.teamBase, { MeasureType: "Base" }), NBA_STATS.headers),
    getJson(buildUrl(NBA_STATS.endpoints.teamOpponent, { MeasureType: "Opponent" }), NBA_STATS.headers),
  ]);

  const adv = index(rowsToObjects(advanced), "TEAM_ID");
  const bas = index(rowsToObjects(base), "TEAM_ID");
  const opp = index(rowsToObjects(opponent), "TEAM_ID");

  return Object.keys(adv).map((teamId) => ({
    nbaTeamId: Number(teamId),
    teamName: adv[teamId].TEAM_NAME,
    offRating: adv[teamId].OFF_RATING,
    defRating: adv[teamId].DEF_RATING,
    netRating: adv[teamId].NET_RATING,
    pace: adv[teamId].PACE,
    tsPct: adv[teamId].TS_PCT,
    astPct: adv[teamId].AST_PCT,
    pointsPerGame: bas[teamId]?.PTS,
    pointsAllowedPerGame: opp[teamId]?.OPP_PTS,
  }));
}

export async function fetchNbaPlayerStats() {
  const json = await getJson(
    buildUrl(NBA_STATS.endpoints.players, { MeasureType: "Base" }),
    NBA_STATS.headers
  );
  return rowsToObjects(json).map((p) => ({
    nbaPlayerId: p.PLAYER_ID,
    name: p.PLAYER_NAME,
    nbaTeamId: p.TEAM_ID,
    teamAbbr: p.TEAM_ABBREVIATION,
    games: p.GP,
    ppg: p.PTS,
    rpg: p.REB,
    apg: p.AST,
    spg: p.STL,
    bpg: p.BLK,
    minutes: p.MIN,
    // TS% not in base player set; derive: PTS / (2*(FGA + 0.44*FTA))
    tsPct: tsFrom(p),
  }));
}

function tsFrom(p) {
  const denom = 2 * ((p.FGA ?? 0) + 0.44 * (p.FTA ?? 0));
  return denom > 0 ? +(p.PTS / denom).toFixed(3) : 0;
}

function index(rows, key) {
  const out = {};
  for (const r of rows) out[r[key]] = r;
  return out;
}
