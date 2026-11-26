// Gera js/snapshot.js com os dados reais da temporada (ESPN, API pública).
// Uso:  node tools/atualizar-dados.mjs            (temporada configurada abaixo)
//       node tools/atualizar-dados.mjs 2027       (outra temporada)
// O site funciona sem este arquivo atualizado: ao abrir, ele busca os jogos novos
// na API. O snapshot é a rede de segurança quando a API não responde.

import { writeFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const SEASON = Number(process.argv[2] || 2026);
const LEAGUE = "bra.1";
const BASE = `https://site.api.espn.com/apis/site/v2/sports/soccer/${LEAGUE}`;
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "js", "snapshot.js");

async function getJSON(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { "accept": "application/json" } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i === tries - 1) throw new Error(`${url}: ${e.message}`);
      await new Promise((res) => setTimeout(res, 800 * (i + 1)));
    }
  }
}

const etDate = (iso) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(iso)).replace(/-/g, "");

const scoreOf = (c) => (c.score == null ? null : typeof c.score === "object" ? Number(c.score.value) : Number(c.score));

function toMatch(ev) {
  const c = ev.competitions[0];
  const h = c.competitors.find((x) => x.homeAway === "home");
  const a = c.competitors.find((x) => x.homeAway === "away");
  const state = c.status.type.state; // pre | in | post
  const done = state === "post" && c.status.type.completed !== false;
  return {
    id: ev.id,
    date: ev.date,
    h: h.team.id,
    a: a.team.id,
    hs: state === "pre" ? null : scoreOf(h),
    as: state === "pre" ? null : scoreOf(a),
    state: done ? "post" : state,
    status: c.status.type.name,
    venue: c.venue ? c.venue.fullName : "",
  };
}

const teamsRaw = (await getJSON(`${BASE}/teams`)).sports[0].leagues[0].teams.map((t) => t.team);
const teams = teamsRaw.map((t) => ({
  id: t.id,
  name: t.displayName,
  short: t.shortDisplayName,
  abbr: t.abbreviation,
  color: t.color ? "#" + t.color : "#444444",
  alt: t.alternateColor ? "#" + t.alternateColor : "#eeeeee",
  logo: (t.logos && t.logos[0] && t.logos[0].href) || `https://a.espncdn.com/i/teamlogos/soccer/500/${t.id}.png`,
}));
console.log(`${teams.length} clubes`);

const byId = new Map();
for (const t of teams) {
  const s = await getJSON(`${BASE}/teams/${t.id}/schedule?season=${SEASON}`);
  for (const ev of s.events || []) byId.set(ev.id, toMatch(ev));
}
console.log(`${byId.size} jogos encerrados via agenda dos clubes`);

// Jogos futuros e ao vivo: placar por data, a partir do calendário da liga.
const sb = await getJSON(`${BASE}/scoreboard`);
const calendar = ((sb.leagues && sb.leagues[0] && sb.leagues[0].calendar) || []).map((d) => (typeof d === "string" ? d : d.value || d.startDate));
const last = [...byId.values()].reduce((m, x) => (x.date > m ? x.date : m), "0");
const from = etDate(new Date(new Date(last).getTime() - 3 * 864e5).toISOString());
const days = [...new Set(calendar.map(etDate))].filter((d) => d >= from);
for (const d of days) {
  const r = await getJSON(`${BASE}/scoreboard?dates=${d}`);
  for (const ev of r.events || []) byId.set(ev.id, toMatch(ev));
}
console.log(`${days.length} datas consultadas no placar; total ${byId.size} jogos`);

const matches = [...byId.values()].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
const snapshot = {
  season: SEASON,
  league: LEAGUE,
  generatedAt: new Date().toISOString(),
  calendar: days,
  teams,
  // [id, data ISO, mandante, visitante, gols mandante, gols visitante, estado, estádio]
  matches: matches.map((m) => [m.id, m.date, m.h, m.a, m.hs, m.as, m.state, m.venue]),
};

writeFileSync(OUT, "/* Gerado por tools/atualizar-dados.mjs — não edite à mão. */\nwindow.VC_SNAPSHOT = " + JSON.stringify(snapshot) + ";\n");

// Escudos: baixa em 160px (fundo transparente) os que ainda não existem em img/escudos/.
const CREST_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "img", "escudos");
mkdirSync(CREST_DIR, { recursive: true });
// Também baixa a variante "dark" (contorno claro) usada sobre fundos escuros, em img/escudos/escuro/.
mkdirSync(join(CREST_DIR, "escuro"), { recursive: true });
for (const t of teams) {
  for (const [variant, dir] of [["500", ""], ["500-dark", "escuro"]]) {
    const file = join(CREST_DIR, dir, `${t.id}.png`);
    if (existsSync(file)) continue;
    const url = `https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/${variant}/${t.id}.png&h=160&w=160`;
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      writeFileSync(file, Buffer.from(await r.arrayBuffer()));
      console.log(`escudo baixado (${variant}): ${t.name}`);
    } catch (e) {
      console.warn(`sem escudo ${variant} para ${t.name} (${e.message}); o site usa a versão normal ou a sigla`);
    }
  }
}
const left = matches.filter((m) => m.state !== "post").length;
console.log(`OK: ${OUT} (${matches.length} jogos, ${left} restantes)`);
