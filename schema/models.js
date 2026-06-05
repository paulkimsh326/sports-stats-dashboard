/* ============================================================================
 * NORMALIZED DATA CONTRACT
 * ----------------------------------------------------------------------------
 * The single shape every source is mapped into. Imported by the ingestion layer
 * (to build + validate snapshots) and mirrored by the frontend column config.
 *
 * A LeagueSnapshot is what lands in data/<league>.json:
 *   { meta, teams: Team[], players: Player[] }
 *
 * No data lives here — only the shape, the declared stat fields, and a validator.
 * ========================================================================== */

/**
 * @typedef {Object} Meta
 * @property {"nfl"|"nba"} league
 * @property {string} season            e.g. "2024" (NFL) or "2024-25" (NBA)
 * @property {string} generatedAt       ISO timestamp set by the build
 * @property {string[]} sources         human-readable source list for attribution
 */

/**
 * @typedef {Object} TeamRecord
 * @property {number} w
 * @property {number} l
 * @property {number} [t]               ties (NFL only)
 * @property {number} pct               win pct 0..1
 * @property {string} streak            e.g. "W4"
 */

/**
 * @typedef {Object} Team
 * @property {string} id                stable slug, e.g. "kc", "nyk" (personal-column key)
 * @property {string} name              full display name
 * @property {string} location          city / region
 * @property {string} abbr              short code shown in chips
 * @property {string} color             primary hex
 * @property {string} altColor          secondary hex
 * @property {string} logo              absolute logo URL (ESPN)
 * @property {string} conference        AFC/NFC | East/West
 * @property {string} division          division name ("" for NBA if unused)
 * @property {TeamRecord} record
 * @property {Object} offense           league-specific; see STAT_FIELDS[league].offense
 * @property {Object} defense           league-specific; see STAT_FIELDS[league].defense
 * @property {Object} advanced          league-specific; see STAT_FIELDS[league].advanced
 */

/**
 * @typedef {Object} Player
 * @property {string} id
 * @property {string} name
 * @property {string} teamId            references Team.id
 * @property {string} position
 * @property {Object} stats             league-specific flat map; see STAT_FIELDS[league].player
 */

/**
 * @typedef {Object} LeagueSnapshot
 * @property {Meta} meta
 * @property {Team[]} teams
 * @property {Player[]} players
 */

/* ----------------------------------------------------------------------------
 * Declared stat fields per league. The frontend's column config uses these exact
 * keys; the validator checks teams/players carry them. Add a stat in ONE place.
 * `rank` fields are 1 = best.
 * -------------------------------------------------------------------------- */
export const STAT_FIELDS = {
  nfl: {
    offense:  ["pointsPerGame", "yardsPerGame", "epaPerPlay", "successRate", "rank"],
    defense:  ["pointsAllowedPerGame", "yardsAllowedPerGame", "epaPerPlay", "successRate", "rank"],
    advanced: ["netEpaPerPlay", "turnoverDiff", "pointDiff"],
    player:   ["games", "passYds", "passTd", "int", "rushYds", "rushTd", "rec", "recYds", "recTd", "epa"],
  },
  nba: {
    offense:  ["pointsPerGame", "offRating", "pace", "tsPct", "rank"],
    defense:  ["pointsAllowedPerGame", "defRating", "rank"],
    advanced: ["netRating", "pace", "tsPct", "assistPct"],
    player:   ["games", "ppg", "rpg", "apg", "spg", "bpg", "tsPct", "minutes"],
  },
};

export const LEAGUES = /** @type {const} */ (["nfl", "nba"]);

/* ----------------------------------------------------------------------------
 * Validator — run at build time so a renamed/missing source field fails loudly
 * instead of shipping a half-empty snapshot. Returns an array of error strings
 * (empty = valid).
 * -------------------------------------------------------------------------- */
export function validateSnapshot(snapshot) {
  const errors = [];
  const push = (m) => errors.push(m);

  if (!snapshot || typeof snapshot !== "object") return ["snapshot is not an object"];
  const { meta, teams, players } = snapshot;

  if (!meta || !LEAGUES.includes(meta.league)) push("meta.league missing or invalid");
  if (!meta?.season) push("meta.season missing");
  if (!meta?.generatedAt) push("meta.generatedAt missing");

  const league = meta?.league;
  const fields = STAT_FIELDS[league];
  if (!fields) return [`unknown league: ${league}`].concat(errors);

  if (!Array.isArray(teams) || teams.length === 0) push("teams[] missing or empty");
  if (!Array.isArray(players)) push("players[] missing");

  (teams || []).forEach((tm, i) => {
    const where = `teams[${i}] (${tm?.id ?? "?"})`;
    for (const k of ["id", "name", "abbr", "color", "logo", "conference"])
      if (!tm?.[k]) push(`${where}.${k} missing`);
    if (!tm?.record || typeof tm.record.w !== "number") push(`${where}.record invalid`);
    for (const block of ["offense", "defense", "advanced"]) {
      for (const f of fields[block]) {
        if (tm?.[block]?.[f] === undefined) push(`${where}.${block}.${f} missing`);
      }
    }
  });

  const teamIds = new Set((teams || []).map((t) => t.id));
  (players || []).forEach((p, i) => {
    const where = `players[${i}] (${p?.name ?? "?"})`;
    for (const k of ["id", "name", "teamId", "position"])
      if (!p?.[k]) push(`${where}.${k} missing`);
    if (p?.teamId && !teamIds.has(p.teamId)) push(`${where}.teamId '${p.teamId}' not in teams`);
    for (const f of fields.player)
      if (p?.stats?.[f] === undefined) push(`${where}.stats.${f} missing`);
  });

  return errors;
}
