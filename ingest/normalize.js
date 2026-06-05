/* Map merged source rows into the normalized contract (schema/models.js) and
 * compute offensive/defensive RANKS. Pure functions — no I/O. */
import { SEASONS } from "./config.js";

const slug = (s) => (s || "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 4) || "unk";

/** Assign 1-based ranks over teams by a value accessor. `asc` = lower is better. */
function rank(teams, accessor, asc, assign) {
  [...teams]
    .map((t) => ({ t, v: accessor(t) }))
    .filter((x) => typeof x.v === "number")
    .sort((a, b) => (asc ? a.v - b.v : b.v - a.v))
    .forEach((x, i) => assign(x.t, i + 1));
}

/* ----------------------------------- NFL ----------------------------------- */
export function buildNfl(espnTeams, epaByTeam, players) {
  const teams = espnTeams.map((e) => {
    const epa = epaByTeam[e.abbr] || { offense: {}, defense: {} };
    const pf = perGame(e, "pf"); // ESPN team payload lacks PF/PA per-game reliably;
    const pa = perGame(e, "pa"); // left as undefined unless provided → see note below.
    return {
      id: slug(e.abbr),
      name: e.name,
      location: e.location,
      abbr: e.abbr,
      color: e.color,
      altColor: e.altColor,
      logo: e.logo,
      conference: e.conference ?? inferConf(e.abbr),
      division: e.division ?? "",
      record: e.record,
      offense: {
        pointsPerGame: pf,
        yardsPerGame: undefined,            // populate from nflverse team stats if added
        epaPerPlay: epa.offense.epaPerPlay,
        successRate: epa.offense.successRate,
        rank: 0,
      },
      defense: {
        pointsAllowedPerGame: pa,
        yardsAllowedPerGame: undefined,
        epaPerPlay: epa.defense.epaPerPlay,
        successRate: epa.defense.successRate,
        rank: 0,
      },
      advanced: {
        netEpaPerPlay:
          num(epa.offense.epaPerPlay) !== undefined && num(epa.defense.epaPerPlay) !== undefined
            ? +(epa.offense.epaPerPlay - epa.defense.epaPerPlay).toFixed(3)
            : undefined,
        turnoverDiff: undefined,
        pointDiff: num(pf) !== undefined && num(pa) !== undefined ? +(pf - pa).toFixed(1) : undefined,
      },
      _abbr: e.abbr,
    };
  });

  // Ranks: offense EPA high = good (rank 1); defense EPA low = good (rank 1)
  rank(teams, (t) => t.offense.epaPerPlay, false, (t, r) => (t.offense.rank = r));
  rank(teams, (t) => t.defense.epaPerPlay, true, (t, r) => (t.defense.rank = r));

  const abbrToId = Object.fromEntries(teams.map((t) => [t._abbr, t.id]));
  const normPlayers = players.map((p) => ({
    id: String(p.id),
    name: p.name,
    teamId: abbrToId[p.teamAbbr] ?? "",
    position: p.position ?? "",
    stats: {
      games: p.games ?? 0,
      passYds: p.passYds ?? 0, passTd: p.passTd ?? 0, int: p.int ?? 0,
      rushYds: p.rushYds ?? 0, rushTd: p.rushTd ?? 0,
      rec: p.rec ?? 0, recYds: p.recYds ?? 0, recTd: p.recTd ?? 0,
      epa: p.epa ?? 0,
    },
  })).filter((p) => p.teamId);

  teams.forEach((t) => delete t._abbr);
  return snapshot("nfl", teams, normPlayers, ["nflverse/nflfastR", "ESPN"]);
}

/* ----------------------------------- NBA ----------------------------------- */
export function buildNba(espnTeams, teamStats, players) {
  // match ESPN identity to stats.nba.com by team name (abbr differs across sources)
  const statByName = Object.fromEntries(teamStats.map((s) => [normName(s.teamName), s]));

  const teams = espnTeams.map((e) => {
    const s = statByName[normName(e.name)] || statByName[normName(`${e.location} ${e.shortName}`)] || {};
    return {
      id: slug(e.abbr),
      name: e.name,
      location: e.location,
      abbr: e.abbr,
      color: e.color,
      altColor: e.altColor,
      logo: e.logo,
      conference: e.conference ?? inferNbaConf(e.abbr),
      division: e.division ?? "",
      record: e.record,
      offense: {
        pointsPerGame: s.pointsPerGame,
        offRating: s.offRating,
        pace: s.pace,
        tsPct: s.tsPct,
        rank: 0,
      },
      defense: {
        pointsAllowedPerGame: s.pointsAllowedPerGame,
        defRating: s.defRating,
        rank: 0,
      },
      advanced: {
        netRating: s.netRating,
        pace: s.pace,
        tsPct: s.tsPct,
        assistPct: s.astPct,
      },
      _nbaTeamId: s.nbaTeamId,
    };
  });

  rank(teams, (t) => t.offense.offRating, false, (t, r) => (t.offense.rank = r));
  rank(teams, (t) => t.defense.defRating, true, (t, r) => (t.defense.rank = r));

  const idByNba = Object.fromEntries(teams.filter((t) => t._nbaTeamId).map((t) => [t._nbaTeamId, t.id]));
  const normPlayers = players.map((p) => ({
    id: String(p.nbaPlayerId),
    name: p.name,
    teamId: idByNba[p.nbaTeamId] ?? "",
    position: p.position ?? "N/A",
    stats: {
      games: p.games ?? 0, ppg: p.ppg ?? 0, rpg: p.rpg ?? 0, apg: p.apg ?? 0,
      spg: p.spg ?? 0, bpg: p.bpg ?? 0, tsPct: p.tsPct ?? 0, minutes: p.minutes ?? 0,
    },
  })).filter((p) => p.teamId);

  teams.forEach((t) => delete t._nbaTeamId);
  return snapshot("nba", teams, normPlayers, ["stats.nba.com", "ESPN"]);
}

/* --------------------------------- helpers --------------------------------- */
function snapshot(league, teams, players, sources) {
  return {
    meta: { league, season: SEASONS[league], generatedAt: new Date().toISOString(), sources },
    teams,
    players,
  };
}
function num(v) { return typeof v === "number" && !Number.isNaN(v) ? v : undefined; }
function perGame() { return undefined; } // placeholder hook; PF/PA per-game can come from nflverse team stats
function normName(s) { return (s || "").toLowerCase().replace(/[^a-z]/g, ""); }
function inferConf(abbr) {
  const afc = ["BUF","MIA","NE","NYJ","BAL","CIN","CLE","PIT","HOU","IND","JAX","TEN","DEN","KC","LV","LAC"];
  return afc.includes(abbr) ? "AFC" : "NFC";
}
function inferNbaConf(abbr) {
  const east = ["ATL","BOS","BKN","CHA","CHI","CLE","DET","IND","MIA","MIL","NY","NYK","ORL","PHI","TOR","WAS"];
  return east.includes(abbr) ? "East" : "West";
}
