/* NBA games adapter — schedule, live scores, final scores, and playoff/finals
 * series metadata from ESPN's public scoreboard endpoint. No key required.
 */
import { getJson } from "../lib/http.js";
import { ESPN, SEASONS } from "../config.js";

export async function fetchNbaGames() {
  const url = buildScoreboardUrl();
  const json = await getJson(url);
  const events = json.events ?? [];
  const games = events.map(normalizeGame).sort((a, b) => a.date.localeCompare(b.date));
  const series = buildSeries(games);
  const now = new Date();

  return {
    meta: {
      league: "nba",
      season: json.leagues?.[0]?.season?.displayName ?? SEASONS.nba,
      generatedAt: new Date().toISOString(),
      source: "ESPN scoreboard",
      sourceUrl: url,
      window: dateWindow(),
    },
    series,
    games,
    recent: games.filter((g) => g.status.state === "post").slice(-8).reverse(),
    live: games.filter((g) => g.status.state === "in"),
    upcoming: games.filter((g) => g.status.state === "pre" && new Date(g.date) >= now).slice(0, 10),
  };
}

function buildScoreboardUrl() {
  const w = dateWindow();
  const params = new URLSearchParams({
    limit: "1000",
    dates: `${w.from}-${w.to}`,
  });
  return `${ESPN.nbaScoreboard}?${params}`;
}

function dateWindow() {
  const now = new Date();
  const from = addDays(now, -ESPN.nbaGamesWindow.lookbackDays);
  const to = addDays(now, ESPN.nbaGamesWindow.lookaheadDays);
  return { from: ymd(from), to: ymd(to) };
}

function normalizeGame(event) {
  const comp = event.competitions?.[0] ?? {};
  const status = comp.status ?? event.status ?? {};
  const competitors = comp.competitors ?? [];
  const teams = competitors.map((c) => ({
    id: c.team?.id ?? "",
    abbr: c.team?.abbreviation ?? "",
    name: c.team?.displayName ?? "",
    shortName: c.team?.shortDisplayName ?? c.team?.name ?? "",
    logo: c.team?.logo ?? c.team?.logos?.[0]?.href ?? "",
    homeAway: c.homeAway,
    score: numberOrNull(c.score),
    winner: c.winner === true,
    record: c.records?.find((r) => r.type === "total" || r.name === "overall")?.summary ?? "",
  }));
  const home = teams.find((t) => t.homeAway === "home") ?? teams[0] ?? {};
  const away = teams.find((t) => t.homeAway === "away") ?? teams[1] ?? {};
  const note = comp.notes?.[0]?.headline ?? event.note ?? "";
  const series = comp.series ? normalizeSeries(comp.series, teams) : null;

  return {
    id: event.id,
    date: event.date,
    name: event.name,
    shortName: event.shortName,
    note,
    venue: comp.venue?.fullName ?? "",
    neutralSite: comp.neutralSite === true,
    status: {
      state: status.type?.state ?? "",
      completed: status.type?.completed === true,
      description: status.type?.description ?? "",
      detail: status.type?.detail ?? "",
      shortDetail: status.type?.shortDetail ?? "",
      period: status.period ?? 0,
      displayClock: status.displayClock ?? "",
    },
    home,
    away,
    teams,
    series,
  };
}

function normalizeSeries(series, teams) {
  const teamById = Object.fromEntries(teams.map((t) => [t.id, t]));
  return {
    key: seriesKey(series, teams),
    type: series.type ?? "",
    title: series.title ?? "",
    summary: series.summary ?? "",
    completed: series.completed === true,
    totalGames: series.totalCompetitions ?? null,
    competitors: (series.competitors ?? []).map((c) => ({
      id: c.id,
      abbr: teamById[c.id]?.abbr ?? "",
      name: teamById[c.id]?.name ?? "",
      wins: c.wins ?? 0,
      ties: c.ties ?? 0,
    })),
  };
}

function buildSeries(games) {
  const grouped = new Map();
  for (const game of games) {
    if (!game.series?.key) continue;
    const existing = grouped.get(game.series.key) ?? {
      ...game.series,
      games: [],
      lastUpdatedGameDate: game.date,
    };
    existing.summary = game.series.summary || existing.summary;
    existing.completed = game.series.completed;
    existing.competitors = game.series.competitors.length ? game.series.competitors : existing.competitors;
    existing.games.push(game.id);
    existing.lastUpdatedGameDate = game.date > existing.lastUpdatedGameDate ? game.date : existing.lastUpdatedGameDate;
    grouped.set(game.series.key, existing);
  }
  return [...grouped.values()].sort((a, b) => b.lastUpdatedGameDate.localeCompare(a.lastUpdatedGameDate));
}

function seriesKey(series, teams) {
  const ids = (series.competitors ?? []).map((c) => c.id).sort();
  if (ids.length) return `${series.type ?? "series"}:${ids.join("-")}`;
  return teams.map((t) => t.id).sort().join("-");
}

function addDays(date, days) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function ymd(date) {
  return date.toISOString().slice(0, 10).replaceAll("-", "");
}

function numberOrNull(v) {
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}
