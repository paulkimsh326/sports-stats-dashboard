/* nflverse adapter — the free source of truth for EPA & Success Rate.
 * Loads play-by-play CSV and aggregates per team (offense via posteam, defense
 * via defteam). Also loads weekly player stats and aggregates to season totals. */
import { getText } from "../lib/http.js";
import { parseCsv, num } from "../lib/csv.js";
import { NFLVERSE, SEASONS } from "../config.js";

/**
 * Aggregate play-by-play into team offense/defense EPA + Success Rate.
 * @returns {Promise<Object>} keyed by team abbr → { offense, defense }
 */
export async function fetchNflTeamEpa() {
  const csv = await getText(NFLVERSE.playByPlay(SEASONS.nfl));
  const plays = parseCsv(csv);
  const { offense, defense, play, epa, success } = NFLVERSE.pbpColumns;

  const off = {}; // abbr → {epaSum,n,succSum,yards}
  const def = {};
  const bump = (bag, team) => (bag[team] ??= { epaSum: 0, n: 0, succSum: 0, points: 0 });

  for (const p of plays) {
    const e = num(p[epa]);
    const isPlay = num(p[play]) === 1;
    if (!isPlay || e === undefined) continue;
    const offTeam = p[offense];
    const defTeam = p[defense];
    const s = num(p[success]) ?? 0;
    if (offTeam) { const b = bump(off, offTeam); b.epaSum += e; b.succSum += s; b.n++; }
    if (defTeam) { const b = bump(def, defTeam); b.epaSum += e; b.succSum += s; b.n++; }
  }

  const out = {};
  const finalize = (bag) => ({
    epaPerPlay: bag.n ? +(bag.epaSum / bag.n).toFixed(3) : 0,
    successRate: bag.n ? +(bag.succSum / bag.n).toFixed(3) : 0,
    plays: bag.n,
  });
  for (const team of new Set([...Object.keys(off), ...Object.keys(def)])) {
    out[team] = {
      offense: finalize(off[team] ?? { n: 0, epaSum: 0, succSum: 0 }),
      // defensive EPA: lower (more negative) is better — same number, interpreted inversely
      defense: finalize(def[team] ?? { n: 0, epaSum: 0, succSum: 0 }),
    };
  }
  return out;
}

/**
 * Season player stats aggregated from weekly rows.
 * @returns {Promise<Array>} player rows keyed for normalize.js
 */
export async function fetchNflPlayerStats() {
  const csv = await getText(NFLVERSE.playerStats(SEASONS.nfl));
  const weekly = parseCsv(csv);

  const byPlayer = {};
  for (const w of weekly) {
    const id = w.player_id || w.gsis_id;
    if (!id) continue;
    const acc = (byPlayer[id] ??= {
      id, name: w.player_display_name || w.player_name, teamAbbr: w.recent_team || w.team,
      position: w.position, games: 0,
      passYds: 0, passTd: 0, int: 0, rushYds: 0, rushTd: 0, rec: 0, recYds: 0, recTd: 0, epa: 0,
    });
    acc.games += 1;
    acc.teamAbbr = w.recent_team || w.team || acc.teamAbbr;
    acc.passYds += num(w.passing_yards) ?? 0;
    acc.passTd  += num(w.passing_tds) ?? 0;
    acc.int     += num(w.interceptions) ?? 0;
    acc.rushYds += num(w.rushing_yards) ?? 0;
    acc.rushTd  += num(w.rushing_tds) ?? 0;
    acc.rec     += num(w.receptions) ?? 0;
    acc.recYds  += num(w.receiving_yards) ?? 0;
    acc.recTd   += num(w.receiving_tds) ?? 0;
    acc.epa     += (num(w.passing_epa) ?? 0) + (num(w.rushing_epa) ?? 0) + (num(w.receiving_epa) ?? 0);
  }
  return Object.values(byPlayer).map((p) => ({ ...p, epa: +p.epa.toFixed(2) }));
}
