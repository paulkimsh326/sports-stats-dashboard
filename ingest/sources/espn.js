/* ESPN hidden API adapter — team identity (abbr, location, colors, logo) and
 * standings (W-L, streak). No key, CORS-friendly. Returns raw-ish rows that
 * normalize.js maps into the contract. */
import { getJson } from "../lib/http.js";
import { ESPN } from "../config.js";

/** @returns {Promise<Array>} one entry per team with identity + record */
export async function fetchEspnTeams(league) {
  const data = await getJson(ESPN.teams[league]);
  // shape: sports[0].leagues[0].teams[].team
  const teams = data?.sports?.[0]?.leagues?.[0]?.teams ?? [];
  const standings = await fetchStandings(league).catch(() => ({}));

  return teams.map(({ team }) => {
    const rec = standings[team.id] || parseRecordSummary(team);
    return {
      espnId: team.id,
      abbr: team.abbreviation,
      name: team.displayName,
      location: team.location,
      shortName: team.shortDisplayName,
      color: team.color ? `#${team.color}` : "#666666",
      altColor: team.alternateColor ? `#${team.alternateColor}` : "#999999",
      logo: team.logos?.[0]?.href ?? "",
      record: rec,
    };
  });
}

/** Map team.id → {w,l,t,pct,streak} from the standings endpoint. */
async function fetchStandings(league) {
  const data = await getJson(ESPN.standings[league]);
  const out = {};
  const groups = data?.children ?? [data];
  for (const g of groups) {
    const entries = g?.standings?.entries ?? [];
    for (const e of entries) {
      const id = e.team?.id;
      if (!id) continue;
      const stat = (name) => e.stats?.find((s) => s.name === name)?.value;
      out[id] = {
        w: stat("wins") ?? 0,
        l: stat("losses") ?? 0,
        t: stat("ties") ?? 0,
        pct: stat("winPercent") ?? 0,
        streak: streakString(stat("streak")),
      };
    }
  }
  return out;
}

function streakString(v) {
  if (v === undefined || v === null) return "";
  const n = Math.round(v);
  return n === 0 ? "—" : (n > 0 ? `W${n}` : `L${Math.abs(n)}`);
}

/** Fallback record from the teams payload when standings is unavailable. */
function parseRecordSummary(team) {
  const summary = team.record?.items?.[0]?.summary; // e.g. "12-5"
  if (!summary) return { w: 0, l: 0, t: 0, pct: 0, streak: "" };
  const [w, l, t] = summary.split("-").map(Number);
  const games = (w || 0) + (l || 0) + (t || 0);
  return { w: w || 0, l: l || 0, t: t || 0, pct: games ? (w || 0) / games : 0, streak: "" };
}
