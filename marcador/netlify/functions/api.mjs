// Backend: consulta API-Football y deja la respuesta en el caché de Netlify,
// así 50 visitantes (o 500) comparten la misma consulta.
const API = "https://v3.football.api-sports.io";
const TZ = "America/Argentina/Buenos_Aires";
const SEASON = 2026;
// Ligas a mostrar, en orden: Liga Profesional, Primera Nacional, Copa Argentina,
// Libertadores, Champions, LaLiga, Premier League
const LIGAS = [128, 129, 130, 13, 2, 140, 39];
const VIVO = ["1H", "2H", "ET", "BT", "P", "LIVE", "INT", "HT"];

const out = (data, ttl) => new Response(JSON.stringify(data), {
  headers: {
    "Content-Type": "application/json",
    "Netlify-CDN-Cache-Control": `public, s-maxage=${ttl}, stale-while-revalidate=120, durable`,
    "Cache-Control": "public, max-age=60",
  },
});
const fail = (msg) => new Response(JSON.stringify({ error: msg }), {
  status: 502,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

async function call(path) {
  const r = await fetch(API + path, { headers: { "x-apisports-key": process.env.API_FOOTBALL_KEY || "" } });
  const j = await r.json();
  const e = j.errors;
  if (!r.ok || (Array.isArray(e) ? e.length : e && Object.keys(e).length)) throw new Error(JSON.stringify(e) || "API");
  return j.response;
}

export default async (req) => {
  const q = new URL(req.url).searchParams;
  try {
    if (q.get("t") === "standings") {
      const res = await call(`/standings?league=128&season=${SEASON}`);
      const grupos = (res[0]?.league?.standings || []).map((g) => ({
        n: g[0]?.group || "",
        r: g.map((x) => ({ r: x.rank, n: x.team.name, pj: x.all.played, g: x.all.win, e: x.all.draw, p: x.all.lose, dg: x.goalsDiff, pts: x.points })),
      }));
      return out(grupos, 21600);
    }
    const d = q.get("date") || "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return fail("fecha inválida");
    const res = await call(`/fixtures?date=${d}&timezone=${TZ}`);
    const g = {};
    for (const x of res) {
      const id = x.league.id;
      if (!LIGAS.includes(id)) continue;
      (g[id] ??= { id, n: x.league.name, c: x.league.country, m: [] }).m.push({
        s: x.fixture.status.short, e: x.fixture.status.elapsed, t: x.fixture.date,
        h: x.teams.home.name, a: x.teams.away.name, hl: x.teams.home.logo, al: x.teams.away.logo, hs: x.goals.home, as: x.goals.away,
      });
    }
    const data = LIGAS.filter((id) => g[id]).map((id) => ({ ...g[id], m: g[id].m.sort((a, b) => (a.t < b.t ? -1 : 1)) }));
    const hoy = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
    const activo = data.some((l) => l.m.some((m) => VIVO.includes(m.s) || (m.s === "NS" && new Date(m.t) - Date.now() < 2700000)));
    return out(data, d === hoy ? (activo ? 600 : 2700) : 7200);
  } catch (e) {
return fail("No se pudo consultar la API de fútbol: " + e.message);
  }
};
export const config = { path: "/api" };
