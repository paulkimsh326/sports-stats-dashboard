/* ============================================================================
 * INGESTION CONFIG — the single source of truth for seasons, endpoints, headers,
 * and source-field mappings. Bump the season here each year; nothing else needs
 * to change. URLs/filenames are centralized so an upstream rename is a one-line fix.
 * ========================================================================== */

export const SEASONS = {
  nfl: "2024",       // nflverse uses the start year of the season
  nba: "2025-26",    // stats.nba.com season format
};

/* ---- ESPN hidden API (team identity + standings; CORS-friendly, no key) ---- */
export const ESPN = {
  teams: {
    nfl: "https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams",
    nba: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams",
  },
  standings: {
    nfl: "https://site.api.espn.com/apis/v2/sports/football/nfl/standings",
    nba: "https://site.api.espn.com/apis/v2/sports/basketball/nba/standings",
  },
  nbaScoreboard: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard",
  nbaGamesWindow: {
    lookbackDays: 14,
    lookaheadDays: 45,
  },
};

/* ---- nflverse / nflfastR (EPA + success rate via play-by-play; player stats) ----
 * Released as CSV on GitHub; fetchable by URL. Filenames occasionally change —
 * if a build 404s, confirm the current asset name on the releases page and update.
 *   https://github.com/nflverse/nflverse-data/releases
 */
export const NFLVERSE = {
  base: "https://github.com/nflverse/nflverse-data/releases/download",
  playByPlay: (season) => `${NFLVERSE.base}/pbp/play_by_play_${season}.csv`,
  // recent nflverse names weekly player stats "stats_player_week_<season>.csv"
  playerStats: (season) => `${NFLVERSE.base}/player_stats/stats_player_week_${season}.csv`,
  // PBP column names we depend on (mapped in normalize.js); kept here for visibility
  pbpColumns: {
    offense: "posteam",
    defense: "defteam",
    epa: "epa",
    success: "success",
    play: "play",        // 1 for a real scrimmage play
    passOrRush: ["pass", "rush"],
  },
};

/* ---- stats.nba.com (advanced ratings + base + players) ----
 * Undocumented official API. Requires browser-like headers or it hangs/403s.
 * Response shape: { resultSets:[{ headers:[...], rowSet:[[...]] }] }.
 */
export const NBA_STATS = {
  base: "https://stats.nba.com/stats",
  // many params are required-but-empty; keep the full set to avoid 400s
  commonParams: {
    LeagueID: "00",
    PerMode: "PerGame",
    SeasonType: "Regular Season",
    Conference: "", Division: "", DateFrom: "", DateTo: "", GameScope: "",
    GameSegment: "", LastNGames: "0", Location: "", MeasureType: "Base",
    Month: "0", OpponentTeamID: "0", Outcome: "", PORound: "0", PaceAdjust: "N",
    PlayerExperience: "", PlayerPosition: "", PlusMinus: "N", Rank: "N",
    SeasonSegment: "", ShotClockRange: "", StarterBench: "", TeamID: "0",
    TwoWay: "0", VsConference: "", VsDivision: "", Period: "0",
  },
  endpoints: {
    teamBase: "leaguedashteamstats",       // MeasureType=Base   → PTS, OPP via opponent set
    teamAdvanced: "leaguedashteamstats",   // MeasureType=Advanced → OFF/DEF/NET RATING, PACE, TS_PCT
    teamOpponent: "leaguedashteamstats",   // MeasureType=Opponent → points allowed
    players: "leaguedashplayerstats",
  },
  // required headers — without these stats.nba.com will not respond
  headers: {
    "Host": "stats.nba.com",
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.nba.com/",
    "Origin": "https://www.nba.com",
    "x-nba-stats-origin": "stats",
    "x-nba-stats-token": "true",
    "Connection": "keep-alive",
  },
};

export const OUTPUT_DIR = new URL("../data/", import.meta.url).pathname;

export const HTTP = {
  retries: 3,
  backoffMs: 1500,
  timeoutMs: 30000,
};
