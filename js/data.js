/* Vai Cair! — camada de dados.
 * Fonte ao vivo: API pública da ESPN (CORS aberto, sem chave).
 * Rede de segurança: window.VC_SNAPSHOT (js/snapshot.js), gerado por tools/atualizar-dados.mjs.
 * A tabela é sempre recalculada a partir dos resultados (conferida contra a classificação oficial).
 */
(function () {
  "use strict";
  var LEAGUE = "bra.1";
  var BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer/" + LEAGUE;
  var STANDINGS = "https://site.api.espn.com/apis/v2/sports/soccer/" + LEAGUE + "/standings";
  var TIMEOUT = 12000;

  function fetchJSON(url) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, TIMEOUT) : null;
    return fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  // A ESPN agrupa os jogos pelo dia no fuso de Nova York.
  var etFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
  function etDay(d) { return etFmt.format(d instanceof Date ? d : new Date(d)).replace(/-/g, ""); }

  function parseMinute(st) {
    var dc = (st && st.displayClock) || "", m = dc.match(/(\d+)'?\s*(?:\+\s*(\d+))?/);
    var min = m ? Number(m[1]) + (m[2] ? Number(m[2]) : 0) : 0;
    if (st && st.type && st.type.name === "STATUS_HALFTIME") min = 45;
    if (!min && st && st.clock) min = Math.floor(Number(st.clock) / 60);
    return min;
  }
  function scoreOf(c) { return c.score == null ? null : typeof c.score === "object" ? Number(c.score.value) : Number(c.score); }

  function parseEvent(ev) {
    var c = ev.competitions[0], st = c.status || ev.status;
    var h = c.competitors.find(function (x) { return x.homeAway === "home"; });
    var a = c.competitors.find(function (x) { return x.homeAway === "away"; });
    var type = st.type || {}, state = type.state;
    var postponed = /POSTPONED|CANCELED|SUSPENDED|DELAYED/.test(type.name || "");
    if (state === "post" && (type.completed === false || postponed)) state = "pre";
    return {
      id: ev.id, date: ev.date, h: h.team.id, a: a.team.id,
      hs: state === "pre" ? null : scoreOf(h), as: state === "pre" ? null : scoreOf(a),
      state: state, status: type.name || "", detail: type.shortDetail || type.detail || "",
      minute: state === "in" ? parseMinute(st) : 0, postponed: postponed,
      venue: c.venue ? c.venue.fullName : "",
    };
  }

  function fromSnapshot(snap) {
    var matches = {};
    snap.matches.forEach(function (r) {
      matches[r[0]] = { id: r[0], date: r[1], h: r[2], a: r[3], hs: r[4], as: r[5], state: r[6], venue: r[7] || "", minute: 0, status: "", detail: "" };
    });
    return { season: snap.season, generatedAt: snap.generatedAt, calendar: snap.calendar || [], teams: snap.teams, matches: matches };
  }

  // Busca os dias que podem ter mudado desde o snapshot e funde por id do jogo.
  function refreshFull(store) {
    return fetchJSON(BASE + "/scoreboard").then(function (sb) {
      var L = sb.leagues && sb.leagues[0];
      var cal = ((L && L.calendar) || []).map(function (d) { return typeof d === "string" ? d : d.value || d.startDate; });
      if (cal.length) store.calendar = Array.from(new Set(cal.map(etDay)));
      var changed = mergeEvents(store, sb.events || []);
      var gen = store.generatedAt ? new Date(Date.parse(store.generatedAt) - 2 * 864e5) : new Date(0);
      var from = etDay(gen), today = etDay(new Date());
      var days = store.calendar.filter(function (d) { return d >= from && d !== today; });
      // dias sem jogo pendente e já cobertos pelo snapshot não precisam ser baixados de novo
      return Promise.all(days.map(function (d) {
        return fetchJSON(BASE + "/scoreboard?dates=" + d).then(function (r) { return mergeEvents(store, r.events || []); }).catch(function () { return []; });
      })).then(function (lists) {
        lists.forEach(function (l) { changed = changed.concat(l); });
        return changed;
      });
    });
  }

  // Atualização leve durante a rodada: só os dias dos jogos "quentes".
  function refreshDays(store, days) {
    return Promise.all(days.map(function (d) {
      return fetchJSON(BASE + "/scoreboard?dates=" + d).then(function (r) { return mergeEvents(store, r.events || []); });
    })).then(function (lists) { return lists.reduce(function (a, b) { return a.concat(b); }, []); });
  }

  function mergeEvents(store, events) {
    var changed = [];
    events.forEach(function (ev) {
      var m;
      try { m = parseEvent(ev); } catch (e) { return; }
      var old = store.matches[m.id];
      if (!m.venue && old) m.venue = old.venue;
      if (!old || old.hs !== m.hs || old.as !== m.as || old.state !== m.state || old.minute !== m.minute || old.date !== m.date) {
        changed.push({ before: old ? Object.assign({}, old) : null, after: m });
      }
      store.matches[m.id] = m;
    });
    return changed;
  }

  // Ajustes de pontos (punições): diferença entre a classificação oficial e a recalculada.
  function fetchAdjustments(store, computed) {
    return fetchJSON(STANDINGS + "?season=" + store.season).then(function (d) {
      var entries = (d.children && d.children[0] && d.children[0].standings.entries) || [];
      var adj = {}, any = false;
      entries.forEach(function (e) {
        var s = {}; (e.stats || []).forEach(function (x) { s[x.name] = x.value; });
        var c = computed[e.team.id];
        if (c && s.gamesPlayed === c.pl && s.points !== c.pts) { adj[e.team.id] = s.points - c.pts; any = true; }
      });
      return any ? adj : {};
    });
  }

  window.VCData = {
    fromSnapshot: fromSnapshot, refreshFull: refreshFull, refreshDays: refreshDays,
    fetchAdjustments: fetchAdjustments, etDay: etDay,
  };
})();
