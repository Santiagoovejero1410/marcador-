// Backend: consulta API-Football y deja la respuesta en el caché de Netlify,
// así 50 visitantes (o 500) comparten la misma consulta.
const API = "https://v3.football.api-sports.io";
const TZ = "America/Argentina/Buenos_Aires";
const SEASON = 2026;
// Ligas a mostrar, en orden: Liga Profesional, Primera Nacional, Copa Argentina,
// Libertadores, Champions, LaLiga, Premier League// Backend (plan Pro): consulta API-Football y deja la respuesta en el caché de Netlify.
const API = "https://v3.football.api-sports.io";
const TZ = "America/Argentina/Buenos_Aires";
// Ligas que se muestran, en este orden (IDs de API-Football).
// Argentina (Liga Profesional, Primera Nacional, Copa Argentina), Libertadores, Champions,
// Chile, Venezuela, Paraguay, Uruguay, Bolivia, Ecuador (Liga Pro), Colombia, México, MLS,
// Premier, Serie A, Ligue 1, LaLiga, Bundesliga, Portugal, Arabia Saudita
const LIGAS = [128, 129, 130, 13, 2, 265, 299, 250, 268, 344, 242, 239, 262, 253, 39, 135, 61, 140, 78, 94, 307];
// Paraguay y Uruguay juegan Apertura y Clausura y a veces cambian de ID: también se detectan por país y nombre
const EXTRA = (l) => (l.country === "Uruguay" && /primera/i.test(l.name) && !/amateur|women|femen|reserve/i.test(l.name)) ||
  (l.country === "Paraguay" && /profesional|primera/i.test(l.name) && !/women|femen|reserve/i.test(l.name));
const orden = (l) => { const i = LIGAS.indexOf(l.id); return i >= 0 ? i : LIGAS.indexOf(l.country === "Paraguay" ? 250 : 268) + 0.5; };
const TABLAS = LIGAS.filter((id) => id !== 130);
const VIVO = ["1H", "2H", "ET", "BT", "P", "LIVE", "INT", "HT"];

// Ligas que arrancan en julio (Europa, Arabia Saudita, México): la temporada lleva el año de inicio. Resto: año calendario.
function temporada(id) {
  const d = new Date(), y = d.getUTCFullYear();
  return [140, 39, 2, 135, 61, 78, 94, 307, 262].includes(id) && d.getUTCMonth() < 6 ? y - 1 : y;
}
const out = (data, ttl) => new Response(JSON.stringify(data), {
  headers: {
    "Content-Type": "application/json",
    "Netlify-CDN-Cache-Control": `public, s-maxage=${ttl}, stale-while-revalidate=120, durable`,
    "Cache-Control": "public, max-age=30",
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
  const t = q.get("t");
  try {
    if (t === "standings") {
      const l = +q.get("l") || 128;
      if (!TABLAS.includes(l)) return fail("liga inválida");
      const res = await call(`/standings?league=${l}&season=${temporada(l)}`);
      const grupos = (res[0]?.league?.standings || []).map((g) => ({
        n: g[0]?.group || "",
        r: g.map((x) => ({ r: x.rank, n: x.team.name, l: x.team.logo, pj: x.all.played, g: x.all.win, e: x.all.draw, p: x.all.lose, dg: x.goalsDiff, pts: x.points })),
      }));
      return out(grupos, 21600);
    }
    if (t === "match") {
      const id = q.get("id") || "";
      if (!/^\d+$/.test(id)) return fail("id inválido");
      const x = (await call(`/fixtures?id=${id}&timezone=${TZ}`))[0];
      if (!x) return fail("partido no encontrado");
      const ev = (x.events || [])
        .filter((e) => ["Goal", "Card"].includes(e.type) && e.detail !== "Missed Penalty")
        .map((e) => ({ m: e.time.elapsed + (e.time.extra ? "+" + e.time.extra : ""), d: e.detail || "", p: e.player?.name || "", s: e.type === "Goal" ? e.assist?.name || "" : "", tm: e.team?.name || "" }));
      const s = x.fixture.status.short;
      return out({ h: x.teams.home.name, a: x.teams.away.name, hs: x.goals.home, as: x.goals.away, s, ev }, VIVO.includes(s) ? 60 : 21600);
    }
    const d = q.get("date") || "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return fail("fecha inválida");
    const res = await call(`/fixtures?date=${d}&timezone=${TZ}`);
    const g = {};
    for (const x of res) {
      const id = x.league.id;
      if (!LIGAS.includes(id) && !EXTRA(x.league)) continue;
      (g[id] ??= { id, n: x.league.name, c: x.league.country, country: x.league.country, m: [] }).m.push({
        id: x.fixture.id, s: x.fixture.status.short, e: x.fixture.status.elapsed, t: x.fixture.date,
        h: x.teams.home.name, a: x.teams.away.name, hl: x.teams.home.logo, al: x.teams.away.logo, hs: x.goals.home, as: x.goals.away,
      });
    }
    const data = Object.values(g).sort((a, b) => orden(a) - orden(b)).map((l) => ({ ...l, m: l.m.sort((a, b) => (a.t < b.t ? -1 : 1)) }));
    const hoy = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
    const activo = data.some((l) => l.m.some((m) => VIVO.includes(m.s) || (m.s === "NS" && new Date(m.t) - Date.now() < 2700000)));
    return out(data, d === hoy ? (activo ? 60 : 900) : d < hoy ? 21600 : 3600);
  } catch (e) {
    return fail("No se pudo consultar la API de fútbol: " + e.message);
  }
};
export const config = { path: "/api" };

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
