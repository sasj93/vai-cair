/* Vai Cair! — aplicação (telas, simulador, ao vivo). */
(function () {
  "use strict";
  var C = window.VCCharts, esc = C.esc, VD = window.VCData;
  var E = VCEngineFactory();
  var REL = 4, SIMS = 100000;
  var main = document.getElementById("main");
  var reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  var App = {
    store: null, teams: [], teamById: {}, ids: [], round: {},
    adjustments: {}, S: null, quick: [], table: null, liveTable: null,
    live: null, math: null, base: null, baseKey: "", baseRound: null,
    analyses: {}, analysisKey: "", history: null, thermo: { points: [], events: [] },
    sim: null, simBusy: false, locks: loadLocks(), scoreOpen: {}, simHalf: 0, simRound: null,
    tableMode: "oficial", tableView: "chances", tableSort: "pos",
    teamCell: {}, source: "snapshot", lastUpdate: null, netError: false, computing: false,
    pending: [], version: 0, dataKey: "",
  };

  // ---------- utilidades ----------
  function T(id) { return App.teamById[id]; }
  function nm(id) { return T(id) ? T(id).short : id; }
  var TIGHT = { "Internacional": "Inter", "Athletico-PR": "Athletico", "Chapecoense": "Chape", "Red Bull Bragantino": "Bragantino" };
  function tn(id) { var t = T(id); return t ? (TIGHT[t.short] || TIGHT[t.name] || t.short) : id; }
  function fem(id) { return /Chapecoense|Ponte Preta|Portuguesa|Desportiva|Tuna Luso|Caldense/.test(T(id).name); }
  function art(id) { return fem(id) ? "a" : "o"; }
  function oNm(id) { return art(id) + " " + nm(id); }
  function paraNm(id) { return "para " + oNm(id); }
  function comNm(id) { return "com " + oNm(id); }
  function peloNm(id) { return (fem(id) ? "pela " : "pelo ") + nm(id); }
  function deNm(id) { return (fem(id) ? "da " : "do ") + nm(id); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function sgn(n) { return n > 0 ? "+" + n : n < 0 ? "−" + Math.abs(n) : "0"; }
  function pctTxt(p, status) {
    if (p == null) return "–";
    if (status === "rel") return "100";
    if (status === "safe") return "0";
    if (p <= 0) return status === "open" ? "<1" : "0";
    if (p >= 1) return status === "open" ? ">99" : "100";
    if (p < 0.005) return "<1";
    if (p > 0.995) return ">99";
    return String(Math.round(p * 100));
  }
  function pctFull(p) { return C.fmtP(p); }
  function plural(n, s, p) { return n + " " + (n === 1 ? s : p); }
  function listNames(ids) {
    var ns = ids.map(nm);
    if (ns.length <= 1) return ns.join("");
    return ns.slice(0, -1).join(", ") + " e " + ns[ns.length - 1];
  }

  var dayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit" });
  var timeFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  var dateKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
  function brDay(iso) {
    var d = new Date(iso), parts = dayFmt.formatToParts(d), wd = "", dd = "", mm = "";
    parts.forEach(function (p) { if (p.type === "weekday") wd = p.value.replace(".", ""); if (p.type === "day") dd = p.value; if (p.type === "month") mm = p.value; });
    var today = dateKeyFmt.format(new Date()), that = dateKeyFmt.format(d);
    var tomorrow = dateKeyFmt.format(new Date(Date.now() + 864e5));
    if (that === today) return "Hoje";
    if (that === tomorrow) return "Amanhã";
    return cap(wd) + " " + dd + "/" + mm;
  }
  function brTime(iso) { return timeFmt.format(new Date(iso)).replace(":", "h").replace(/h00$/, "h"); }

  var ICONS = {
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    check: '<path d="M4 12.5l5 5L20 6.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    half: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16" /><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" stroke="none"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    link: '<path d="M10 14l4-4M8.5 16.5l-1 1a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 5 0M15.5 7.5l1-1a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5 0"/>',
    reset: '<path d="M4 4v6h6"/><path d="M5.5 15a7 7 0 1 0 1.6-7.4L4 10"/>',
    fill: '<path d="M4 6h16M4 12h10M4 18h6"/><path d="M17 15l2 2 3-4"/>',
    pin: '<path d="M12 3v10M7 8l5 5 5-5M5 21h14"/>',
  };
  function icon(n) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" stroke-linejoin="miter">' + ICONS[n] + "</svg>"; }

  // dark = versão com contorno claro, para fundos escuros (coluna de jogos, etiquetas vermelhas)
  function crest(id, cls, dark) {
    var t = T(id), size = cls && cls.indexOf("crest-lg") >= 0 ? 72 : cls && cls.indexOf("crest-sm") >= 0 ? 22 : 36;
    return '<img class="crest ' + (cls || "") + '" src="img/escudos/' + (dark ? "escuro/" : "") + id + '.png" alt="" width="' + size + '" height="' + size + '" loading="lazy" decoding="async" data-crest="' + id + '"' + (dark ? ' data-dark="1"' : "") + ">";
  }
  function crestFallback(img) {
    var id = img.getAttribute("data-crest"), t = T(id);
    if (!t) return;
    if (img.dataset.dark && !img.dataset.light) { img.dataset.light = "1"; img.src = "img/escudos/" + id + ".png"; return; }
    if (!img.dataset.tried && t.logo) { img.dataset.tried = "1"; img.src = t.logo; return; }
    var span = document.createElement("span");
    span.className = img.className.replace("crest ", "crest-fb ");
    span.style.background = t.color || "#444";
    span.textContent = t.abbr;
    span.setAttribute("aria-hidden", "true");
    img.replaceWith(span);
  }
  document.addEventListener("error", function (e) { if (e.target && e.target.tagName === "IMG" && e.target.hasAttribute("data-crest")) crestFallback(e.target); }, true);

  // ---------- dados ----------
  function setStore(store) {
    App.store = store;
    App.teams = store.teams.slice();
    App.teamById = {}; App.ids = [];
    App.teams.forEach(function (t) { App.teamById[t.id] = t; App.ids.push(t.id); });
    derive();
  }
  function allMatches() { return Object.keys(App.store.matches).map(function (k) { return App.store.matches[k]; }); }
  function remaining() { return allMatches().filter(function (m) { return m.state !== "post"; }).sort(byDate); }
  function byDate(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }
  function idxOf(id) { return App.ids.indexOf(id); }

  function derive() {
    var ms = allMatches().sort(byDate), cnt = {};
    ms.forEach(function (m) {
      var r = Math.max(cnt[m.h] || 0, cnt[m.a] || 0) + 1;
      App.round[m.id] = r;
      cnt[m.h] = (cnt[m.h] || 0) + 1; cnt[m.a] = (cnt[m.a] || 0) + 1;
    });
    App.S = E.prepare(buildInput());
    App.quick = quickStatus(App.S);
    App.table = standings(App.S);
    App.liveTable = standings(E.prepare(buildInput({ liveAsFinal: true })));
    App.dataKey = ms.map(function (m) { return m.id + m.state + m.hs + "-" + m.as + "@" + (m.minute || 0); }).join("|");
  }

  function buildInput(opts) {
    opts = opts || {};
    var ms = [];
    for (var id in App.store.matches) {
      var m = App.store.matches[id];
      var mm = { id: m.id, date: m.date, h: m.h, a: m.a, hs: m.hs, as: m.as, state: m.state, minute: m.minute || 0 };
      if (opts.reset && opts.reset[m.id]) { mm.state = "pre"; mm.hs = null; mm.as = null; mm.minute = 0; }
      if (opts.liveAsFinal && m.state === "in" && m.hs != null) mm.state = "post";
      ms.push(mm);
    }
    return { teamIds: App.ids, matches: ms, adjustments: App.adjustments, locks: opts.locks || {}, relSpots: REL };
  }

  function quickStatus(S) {
    var B = E.bounds(S), n = S.n, out = [];
    for (var t = 0; t < n; t++) {
      var above = 0, below = 0;
      for (var x = 0; x < n; x++) {
        if (x === t) continue;
        if (B.minP[x] > B.maxP[t] || (B.minP[x] === B.maxP[t] && B.minW[x] > B.maxW[t])) above++;
        else if (B.minP[t] > B.maxP[x] || (B.minP[t] === B.maxP[x] && B.minW[t] > B.maxW[x])) below++;
      }
      out.push({ status: above >= n - REL ? "rel" : below >= REL ? "safe" : "open", champ: above === 0 && below === n - 1 });
    }
    return out;
  }
  function statusOf(i) {
    if (App.math && App.math[i]) return App.math[i].status;
    return App.quick[i] ? App.quick[i].status : "open";
  }

  // Tabela: pontos, vitórias, saldo, gols pró, confronto direto (empate de 2), nome.
  function standings(S) {
    var n = S.n, b = S.base, rows = [];
    for (var i = 0; i < n; i++) rows.push({ i: i, id: S.ids[i], pts: b.pts[i], pl: b.pl[i], w: b.w[i], d: b.d[i], l: b.l[i], gf: b.gf[i], ga: b.ga[i], gd: b.gf[i] - b.ga[i] });
    function key(r) { return ((r.pts * 64 + r.w) * 4096 + (r.gd + 2048)) * 512 + r.gf; }
    rows.sort(function (a, c) { return key(c) - key(a) || nm(a.id).localeCompare(nm(c.id)); });
    for (var k = 0; k + 1 < rows.length; k++) {
      if (key(rows[k]) !== key(rows[k + 1]) || (k + 2 < rows.length && key(rows[k + 2]) === key(rows[k]))) continue;
      if (k > 0 && key(rows[k - 1]) === key(rows[k])) continue;
      var a = rows[k].i, c = rows[k + 1].i, pa = S.h2hPts[a * n + c], pc = S.h2hPts[c * n + a], g = S.h2hGd[a * n + c];
      if (pc > pa || (pc === pa && g < 0)) { var tmp = rows[k]; rows[k] = rows[k + 1]; rows[k + 1] = tmp; }
    }
    rows.forEach(function (r, p) { r.pos = p + 1; });
    return rows;
  }
  function posOf(id, live) { var tb = live ? App.liveTable : App.table; for (var k = 0; k < tb.length; k++) if (tb[k].id === id) return tb[k]; return null; }

  function formOf(id) {
    return allMatches().filter(function (m) { return m.state === "post" && (m.h === id || m.a === id); }).sort(byDate).slice(-5).map(function (m) {
      var my = m.h === id ? m.hs : m.as, ot = m.h === id ? m.as : m.hs;
      return { r: my > ot ? "V" : my === ot ? "E" : "D", m: m };
    });
  }
  function teamRemaining(id) { return remaining().filter(function (m) { return m.h === id || m.a === id; }); }
  function currentRound() { var r = remaining(); return r.length ? Math.min.apply(null, r.map(function (m) { return App.round[m.id]; })) : 38; }
  function totalRounds() { return (App.ids.length - 1) * 2; }
  function liveMatches() { return allMatches().filter(function (m) { return m.state === "in"; }); }

  // ---------- motor em segundo plano ----------
  function fakeWorker() {
    var fw = { onmessage: null, onerror: null };
    var scope = { postMessage: function (m) { setTimeout(function () { if (fw.onmessage) fw.onmessage({ data: m }); }, 0); } };
    VCWorkerMain(E, scope);
    fw.postMessage = function (m) { setTimeout(function () { scope.onmessage({ data: m }); }, 0); };
    return fw;
  }
  function EngineClient() {
    var self = this;
    this.seq = 0; this.cb = {}; this.got = false; this.queue = [];
    try {
      var src = VCEngineFactory.toString() + "\n" + VCWorkerMain.toString() + "\nVCWorkerMain(VCEngineFactory(), self);";
      this.w = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
    } catch (e) { this.w = fakeWorker(); this.fake = true; }
    this.attach();
  }
  EngineClient.prototype.attach = function () {
    var self = this;
    this.w.onmessage = function (ev) {
      self.got = true;
      var m = ev.data, c = self.cb[m.id];
      if (!c) return;
      if (m.type === "progress" || m.type === "historyProgress") { if (c.progress) c.progress(m); return; }
      delete self.cb[m.id];
      if (m.type === "error") c.reject(new Error(m.error)); else c.resolve(m);
    };
    this.w.onerror = function () {
      if (self.fake) return;
      // sem worker (ex.: política do navegador): roda na thread principal
      self.w = fakeWorker(); self.fake = true; self.attach();
      self.queue.forEach(function (msg) { if (self.cb[msg.id]) self.w.postMessage(msg); });
    };
  };
  EngineClient.prototype.send = function (msg, progress) {
    var self = this;
    msg.id = ++this.seq;
    if (this.queue.length > 20) this.queue.shift();
    this.queue.push(msg);
    return new Promise(function (resolve, reject) {
      self.cb[msg.id] = { resolve: resolve, reject: reject, progress: progress };
      self.w.postMessage(msg);
    });
  };
  var mc = new EngineClient(), aux = new EngineClient(), simc = new EngineClient();

  function computeLive() {
    var prev = App.live, myVersion = ++App.version, input = buildInput(), key = App.dataKey;
    App.computing = true; renderStatus();
    // certeza matemática em paralelo (outro worker), independente das simulações
    App.mathKey = key;
    aux.send({ type: "math", input: input }).then(function (m) {
      if (App.mathKey !== key) return;
      App.math = m.math; softRender();
      if (App.live) runAnalyses();
    }).catch(function (e) { console.error(e); });
    return mc.send({ type: "run", input: input, sims: SIMS, chunk: 20000, seed: 20261126, noMath: true }, function (m) {
      if (!App.live && myVersion === App.version) { App.live = m.summary; render(); }
    }).then(function (m) {
      if (myVersion !== App.version) return;
      App.live = m.summary;
      App.computing = false;
      flushEvents(prev);
      recordThermo();
      render();
      if (App.mathKey === key && App.math) runAnalyses();
      computeBaseline();
      if (!App.history) computeHistory();
    }).catch(function (e) { console.error(e); App.computing = false; renderStatus(); });
  }

  function openTeams() {
    var out = [];
    for (var i = 0; i < App.ids.length; i++) {
      var st = statusOf(i);
      if ((App.math && st === "open") || (st !== "safe" && st !== "rel" && App.live && App.live.rel[i] > 0 && App.live.rel[i] < 1)) out.push(i);
    }
    return out;
  }
  function runAnalyses() {
    var key = App.dataKey;
    if (App.analysisKey === key) return;
    // mantém as análises anteriores na tela até as novas chegarem (um gol não muda
    // as combinações possíveis; só o fim de um jogo muda)
    App.analysisKey = key;
    var input = buildInput(), list = openTeams().sort(function (a, b) { return (App.live ? App.live.rel[b] - App.live.rel[a] : 0); });
    var cur = currentRoute();
    if (cur.name === "time") { var ti = idxOf(cur.id); list = [ti].concat(list.filter(function (x) { return x !== ti; })); }
    (function next(k) {
      if (k >= list.length || App.analysisKey !== key) return;
      aux.send({ type: "team", input: input, team: list[k] }).then(function (m) {
        if (App.analysisKey !== key) return;
        App.analyses[App.ids[m.team]] = m.result;
        softRender();
        next(k + 1);
      }).catch(function () { next(k + 1); });
    })(0);
  }
  function ensureAnalysis(id) {
    if (App.analyses[id] || !App.live) return;
    var key = App.dataKey;
    aux.send({ type: "team", input: buildInput(), team: idxOf(id) }).then(function (m) {
      if (App.dataKey !== key) return;
      App.analyses[id] = m.result; softRender();
    });
  }

  // Linha de base: a chance antes do início da rodada em andamento (ou da última).
  function computeBaseline() {
    var started = allMatches().filter(function (m) { return m.state !== "pre"; }).sort(byDate);
    if (!started.length) return;
    var last = started[started.length - 1], r = App.round[last.id], reset = {}, ids = [];
    allMatches().forEach(function (m) { if (App.round[m.id] === r && m.state !== "pre") { reset[m.id] = 1; ids.push(m.id); } });
    var key = r + ":" + ids.sort().join(",");
    if (App.baseKey === key) return;
    App.baseKey = key;
    aux.send({ type: "run", input: buildInput({ reset: reset }), sims: 40000, chunk: 40000, noMath: true, seed: 99 }).then(function (m) {
      if (App.baseKey !== key) return;
      App.base = m.summary; App.baseRound = r; softRender();
    });
  }
  function computeHistory() {
    var posts = allMatches().filter(function (m) { return m.state === "post"; }).length;
    var per = App.ids.length / 2, last = Math.floor(posts / per);
    App.history = { pending: true };
    aux.send({ type: "history", input: buildInput(), perRound: per, fromRound: Math.max(1, last - 9), sims: 15000 }).then(function (m) {
      App.history = { rounds: m.rounds }; softRender();
    }).catch(function () { App.history = null; });
  }

  var simTimer = null;
  function computeSim() {
    clearTimeout(simTimer);
    App.simBusy = true; renderSimSide();
    simTimer = setTimeout(function () {
      var locks = App.locks, key = JSON.stringify(locks) + App.dataKey;
      App.simKey = key;
      simc.send({ type: "run", input: buildInput({ locks: locks }), sims: 60000, chunk: 60000, seed: 7 }).then(function (m) {
        if (App.simKey !== key) return;
        App.sim = m.summary; App.simBusy = false; renderSimSide();
      }).catch(function (e) { console.error(e); App.simBusy = false; renderSimSide(); });
    }, 120);
  }

  // ---------- ao vivo ----------
  function hotDays() {
    var now = Date.now(), days = {};
    allMatches().forEach(function (m) {
      var t = Date.parse(m.date);
      if (m.state === "in" || (m.state === "pre" && t - now < 20 * 60e3 && now - t < 4 * 3600e3)) days[VD.etDay(m.date)] = 1;
    });
    return Object.keys(days);
  }
  var pollTimer = null;
  function schedulePoll() {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, hotDays().length ? 20000 : 300000);
  }
  function poll() {
    if (document.hidden) { schedulePoll(); return; }
    var days = hotDays();
    if (!days.length) days = [VD.etDay(new Date())];
    VD.refreshDays(App.store, days).then(function (changes) {
      App.source = "live"; App.netError = false; App.lastUpdate = new Date();
      if (changes.length) onChanges(changes);
      else renderStatus();
    }).catch(function () { App.netError = true; renderStatus(); renderFacts(); }).then(schedulePoll);
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) poll(); });

  function onChanges(changes) {
    changes.forEach(function (c) {
      var b = c.before, a = c.after;
      if (!b) return;
      var goalsB = (b.hs || 0) + (b.as || 0), goalsA = (a.hs || 0) + (a.as || 0);
      if (a.state === "in" && goalsA > goalsB) {
        var scorer = (a.hs || 0) > (b.hs || 0) ? a.h : a.a;
        App.pending.push({ kind: "goal", m: a, team: scorer });
        App.thermo.events.push({ t: Date.now(), label: "Gol " + deNm(scorer) + ": " + nm(a.h) + " " + a.hs + " × " + a.as + " " + nm(a.a) });
      } else if (b.state !== "post" && a.state === "post") App.pending.push({ kind: "end", m: a });
      else if (b.state === "pre" && a.state === "in") App.pending.push({ kind: "start", m: a });
    });
    derive();
    render();
    computeLive();
    if (currentRoute().name === "simulador") computeSim();
  }
  function flushEvents(prev) {
    if (!App.pending.length) return;
    var evs = App.pending; App.pending = [];
    var moves = [];
    if (prev && App.live) {
      openTeams().forEach(function (i) {
        var d = App.live.rel[i] - prev.rel[i];
        if (Math.abs(d) >= 0.01) moves.push({ i: i, from: prev.rel[i], to: App.live.rel[i], d: d });
      });
      moves.sort(function (a, b) { return Math.abs(b.d) - Math.abs(a.d); });
    }
    var mv = moves.slice(0, 4).map(function (x) {
      return '<span class="delta ' + (x.d > 0 ? "up" : "down") + '">' + icon(x.d > 0 ? "up" : "down") + esc(nm(App.ids[x.i])) + " " + pctTxt(x.from) + "% → " + pctTxt(x.to) + "%</span>";
    }).join("");
    evs.forEach(function (ev) {
      var m = ev.m, score = nm(m.h) + " " + (m.hs == null ? 0 : m.hs) + " × " + (m.as == null ? 0 : m.as) + " " + nm(m.a);
      if (ev.kind === "goal") toast("goal", "Gol " + deNm(ev.team) + "!", score + (m.minute ? " · " + m.minute + "'" : ""), mv);
      else if (ev.kind === "end") toast("", "Fim de jogo", score, mv);
      else toast("", "Começou", nm(m.h) + " × " + nm(m.a), "");
    });
  }
  function toast(kind, title, body, moves) {
    var box = document.getElementById("toasts"), el = document.createElement("div");
    el.className = "toast " + kind;
    el.innerHTML = "<b>" + esc(title) + "</b><p>" + esc(body) + "</p>" + (moves ? '<div class="moves">' + moves + "</div>" : "");
    box.prepend(el);
    while (box.children.length > 2) box.lastElementChild.remove();
    setTimeout(function () { el.classList.add("out"); setTimeout(function () { el.remove(); }, 450); }, 9000);
  }

  // Termômetro: chance de cada ameaçado ao longo do dia (guardado no navegador).
  function thermoKey() { return "vc-thermo-" + dateKeyFmt.format(new Date()); }
  function loadThermo() { try { var x = JSON.parse(localStorage.getItem(thermoKey()) || "null"); if (x && x.points) App.thermo = x; } catch (e) { } }
  function recordThermo() {
    if (!App.live) return;
    var today = dateKeyFmt.format(new Date());
    var anyToday = allMatches().some(function (m) { return m.state !== "pre" && dateKeyFmt.format(new Date(m.date)) === today; }) || liveMatches().length;
    if (!anyToday) return;
    var rel = {}; openTeams().forEach(function (i) { rel[App.ids[i]] = Math.round(App.live.rel[i] * 1000) / 1000; });
    var pts = App.thermo.points, last = pts[pts.length - 1];
    if (last && JSON.stringify(last.rel) === JSON.stringify(rel)) return;
    pts.push({ t: Date.now(), rel: rel });
    if (pts.length > 400) pts.shift();
    try { localStorage.setItem(thermoKey(), JSON.stringify(App.thermo)); } catch (e) { }
  }

  // ---------- FLIP: as placas "re-penduram" quando a ordem muda ----------
  function captureFlip() {
    var out = { rects: {}, texts: {} };
    main.querySelectorAll("[data-flip]").forEach(function (el) { out.rects[el.getAttribute("data-flip")] = el.getBoundingClientRect().top; });
    main.querySelectorAll("[data-sw]").forEach(function (el) { out.texts[el.getAttribute("data-sw")] = el.textContent; });
    return out;
  }
  function playFlip(prev) {
    if (!prev) return;
    main.querySelectorAll("[data-sw]").forEach(function (el) {
      var k = el.getAttribute("data-sw");
      if (k in prev.texts && prev.texts[k] !== el.textContent && !reduceMotion) { el.classList.remove("swap"); void el.offsetWidth; el.classList.add("swap"); }
    });
    if (reduceMotion || !main.animate) return;
    main.querySelectorAll("[data-flip]").forEach(function (el) {
      var k = el.getAttribute("data-flip");
      if (!(k in prev.rects)) return;
      var dy = prev.rects[k] - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 3) return;
      el.animate([{ transform: "translateY(" + dy + "px)" }, { transform: "translateY(-6px)", offset: 0.75 }, { transform: "none" }], { duration: 720, easing: "cubic-bezier(.16,1,.3,1)" });
    });
  }

  // ---------- rotas ----------
  function currentRoute() {
    var h = location.hash.replace(/^#\/?/, ""), q = "";
    var qi = h.indexOf("?"); if (qi >= 0) { q = h.slice(qi + 1); h = h.slice(0, qi); }
    var parts = h.split("/").filter(Boolean);
    if (!parts.length) return { name: "briga" };
    if (parts[0] === "time" && parts[1] && T(parts[1])) return { name: "time", id: parts[1] };
    if (["tabela", "simulador", "jogos", "metodo"].indexOf(parts[0]) >= 0) return { name: parts[0], q: q };
    return { name: "briga" };
  }
  var lastRouteKey = "";
  function render(force) {
    var r = currentRoute(), key = r.name + (r.id || "");
    var same = key === lastRouteKey;
    if (r.name === "simulador" && same && !force && document.activeElement && document.activeElement.closest && document.activeElement.closest(".pick")) { renderSimSide(); renderStatus(); renderFacts(); return; }
    var flip = same ? captureFlip() : null;
    var html;
    try { html = VIEWS[r.name](r); } catch (e) { console.error(e); html = '<div class="plate error-plate"><b>Algo falhou ao montar esta tela.</b><p>' + esc(e.message) + "</p></div>"; }
    var y = window.scrollY;
    main.innerHTML = html;
    if (same) window.scrollTo(0, y); else { window.scrollTo(0, 0); }
    playFlip(flip);
    if (AFTER[r.name]) AFTER[r.name](r);
    lastRouteKey = key;
    document.querySelectorAll(".nav a").forEach(function (a) {
      var on = a.getAttribute("data-route") === r.name || (r.name === "time" && a.getAttribute("data-route") === "briga");
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    renderStatus(); renderFacts();
    document.title = TITLES[r.name] ? TITLES[r.name](r) : "Vai Cair!";
  }
  var softTimer = null;
  function softRender() { clearTimeout(softTimer); softTimer = setTimeout(function () { render(); }, 60); }
  var TITLES = {
    briga: function () { return "Vai Cair! — quem cai no Brasileirão " + App.store.season; },
    tabela: function () { return "Tabela e chances — Vai Cair!"; },
    simulador: function () { return "Simulador — Vai Cair!"; },
    jogos: function () { return "Jogos restantes — Vai Cair!"; },
    metodo: function () { return "Como calculamos — Vai Cair!"; },
    time: function (r) { return "O que " + oNm(r.id) + " precisa para não cair? — Vai Cair!"; },
  };
  window.addEventListener("hashchange", function () {
    var r = currentRoute();
    if (r.name === "simulador") { readLocksFromHash(r.q); computeSim(); }
    if (r.name === "time") ensureAnalysis(r.id);
    render();
    main.focus({ preventScroll: true });
  });

  // ---------- status e fatos ----------
  function renderStatus() {
    var el = document.getElementById("board-status");
    if (!App.store) return;
    var live = liveMatches(), cr = currentRoute();
    var txt;
    if (live.length === 1) { var m = live[0]; txt = "Ao vivo · " + nm(m.h) + " " + m.hs + "×" + m.as + " " + nm(m.a) + " " + (m.minute ? m.minute + "'" : ""); }
    else if (live.length > 1) txt = "Ao vivo · " + live.length + " jogos";
    else {
      var nx = remaining()[0];
      txt = nx ? "Rodada " + currentRound() + " de " + totalRounds() + " · próximo " + brDay(nx.date).toLowerCase() + " " + brTime(nx.date) : "Campeonato encerrado";
    }
    if (App.computing && App.live) txt += " · recalculando";
    el.className = "board-status" + (live.length ? " is-live" : "");
    el.innerHTML = '<div class="lamp-row" aria-hidden="true">' + "<i></i>".repeat(8) + '</div><span class="when">' + esc(txt) + "</span>";
  }
  function renderFacts() {
    var el = document.getElementById("facts"), out = [];
    if (!App.store) return;
    App.quick.forEach(function (q, i) { if (q.champ) out.push('<span><strong>' + esc(nm(App.ids[i])) + "</strong> já é campeão</span>"); });
    var fallen = []; for (var i = 0; i < App.ids.length; i++) if (statusOf(i) === "rel") fallen.push(App.ids[i]);
    if (fallen.length) out.push('<span class="fact-z4"><strong>' + esc(listNames(fallen)) + "</strong> " + (fallen.length > 1 ? "rebaixados" : fem(fallen[0]) ? "rebaixada" : "rebaixado") + "</span>");
    var left = remaining().length;
    out.push("<span><strong>" + left + "</strong> " + (left === 1 ? "jogo restante" : "jogos restantes") + "</span>");
    var src;
    if (App.source === "live" && App.lastUpdate) src = '<span class="fact-src">Dados ao vivo · atualizado ' + esc(brTime(App.lastUpdate.toISOString())) + (App.netError ? " · sem conexão agora" : "") + "</span>";
    else src = '<span class="fact-src' + (App.netError ? " is-stale" : "") + '">' + (App.netError ? "Sem conexão com a fonte · dados de " : "Retrato dos dados de ") + esc(brDay(App.store.generatedAt).toLowerCase() + " " + brTime(App.store.generatedAt)) + "</span>";
    out.push(src);
    el.innerHTML = out.join("");
    var fd = document.getElementById("foot-data");
    if (fd && App.live) fd.textContent = "Modelo ajustado em " + App.live.model.matches + " jogos da temporada " + App.store.season + " · " + App.live.N.toLocaleString("pt-BR") + " simulações por cálculo.";
  }

  // ---------- peças reutilizáveis ----------
  function meter(p, hot) { return '<div class="meter' + (hot ? " hot" : "") + '"><span style="width:' + Math.max(0, Math.min(100, p * 100)).toFixed(1) + '%"></span></div>'; }
  function deltaChip(i) {
    if (!App.base || !App.live) return "";
    var d = App.live.rel[i] - App.base.rel[i];
    if (Math.abs(d) < 0.01) return "";
    var v = Math.round(Math.abs(d) * 100);
    return '<span class="delta ' + (d > 0 ? "up" : "down") + '" title="Desde o início da rodada ' + App.baseRound + '">' + icon(d > 0 ? "up" : "down") + v + "</span>";
  }
  function liveScoreBits(m) {
    var hasScore = m.state !== "pre" && m.hs != null;
    return {
      h: hasScore ? '<span class="s num">' + m.hs + "</span>" : '<span class="s empty num">–</span>',
      a: hasScore ? '<span class="s num">' + m.as + "</span>" : '<span class="s empty num">–</span>',
    };
  }
  function matchSummary(id) { if (!App.live) return null; for (var k = 0; k < App.live.matches.length; k++) if (App.live.matches[k].id === id) return App.live.matches[k]; return null; }

  function verdictLine(id) {
    var i = idxOf(id), st = statusOf(i), a = App.analyses[id];
    if (st === "rel") return { icon: "x", txt: fem(id) ? "Rebaixada matematicamente" : "Rebaixado matematicamente" };
    if (st === "safe") return { icon: "check", txt: "Salvo matematicamente" };
    if (!a || !a.combos) return a && a.tooMany ? { icon: "half", txt: "Muitos jogos pela frente: veja as chances" } : null;
    var sum = selfSummary(a);
    if (sum.guarantee != null) return { icon: "check", txt: "Depende só de si: garante com " + plural(sum.guarantee, "ponto", "pontos") };
    if (sum.anySafe) return { icon: "check", txt: "Depende só de si: " + sum.safeLabels[0].toLowerCase() };
    return { icon: "half", txt: "Precisa de ajuda: nem vencendo tudo garante" };
  }
  function selfSummary(a) {
    var combos = a.combos, byPts = {};
    combos.forEach(function (c) { (byPts[c.pts] = byPts[c.pts] || []).push(c); });
    var ptsList = Object.keys(byPts).map(Number).sort(function (x, y) { return y - x; });
    var guarantee = null;
    for (var k = 0; k < ptsList.length; k++) {
      if (byPts[ptsList[k]].every(function (c) { return c.verdict === "safe"; })) guarantee = ptsList[k]; else break;
    }
    var safeCombos = combos.filter(function (c) { return c.verdict === "safe"; });
    var canEscape = combos.filter(function (c) { return c.verdict !== "rel"; });
    var minEscape = canEscape.length ? Math.min.apply(null, canEscape.map(function (c) { return c.pts; })) : null;
    return { guarantee: guarantee, anySafe: safeCombos.length > 0, safeLabels: safeCombos.map(function (c) { return ownLabel(a, c); }), minEscape: minEscape };
  }
  function ownLabel(a, c) {
    if (!a.ownMatches.length) return "Sem jogos restantes";
    var t = App.ids[a.team];
    return cap(a.ownMatches.map(function (mid, k) {
      var m = App.store.matches[mid], opp = m.h === t ? m.a : m.h, o = c.own[k];
      return o === 0 ? "vence " + oNm(opp) : o === 1 ? "empata " + comNm(opp) : "perde " + paraNm(opp);
    }).join(" e "));
  }

  // ---------- tela: quem vai cair ----------
  var VIEWS = {}, AFTER = {};
  function loadingHtml(msg) { return '<div class="loading" role="status"><div class="lamp-row" aria-hidden="true">' + "<i></i>".repeat(8) + "</div><p>" + esc(msg || "Calculando as chances…") + "</p></div>"; }

  VIEWS.briga = function () {
    var L = App.live;
    if (!L) return loadingHtml("Simulando o fim do campeonato…");
    var n = App.ids.length, open = [], fallen = [], safeNear = [];
    for (var i = 0; i < n; i++) {
      var st = statusOf(i), row = posOf(App.ids[i], true);
      if (st === "rel") fallen.push(i);
      else if (st === "safe") { if (row && row.pos >= Math.floor(n / 2)) safeNear.push(i); }
      else if (L.rel[i] > 0 || (App.math && st === "open")) open.push(i);
    }
    open.sort(function (a, b) { return L.rel[b] - L.rel[a] || posOf(App.ids[b], true).pos - posOf(App.ids[a], true).pos; });
    fallen.sort(function (a, b) { return posOf(App.ids[a], true).pos - posOf(App.ids[b], true).pos; });
    var spots = REL - fallen.length, left = remaining().length;
    var lede;
    if (!left) lede = "Fim de campeonato. O Z4 ficou assim.";
    else if (spots <= 0) lede = "O Z4 já está definido: <em>" + esc(listNames(fallen.map(function (x) { return App.ids[x]; }))) + "</em>.";
    else lede = (fallen.length ? "<em>" + esc(listNames(fallen.map(function (x) { return App.ids[x]; }))) + "</em> já " + (fallen.length > 1 ? "caíram" : "caiu") + ". " : "") +
      "<strong>" + (spots === 1 ? "Resta 1 vaga" : "Restam " + spots + " vagas") + " no Z4</strong> para " + plural(open.length, "clube", "clubes") + " — faltam " + plural(left, "jogo", "jogos") + ".";
    var live = liveMatches().length;
    var h = '<div class="fight"><section class="fight-main" aria-labelledby="t-quem">';
    h += '<div class="fight-head"><h1 class="h1" id="t-quem">' + (spots > 0 && left ? "Quem vai cair?" : "Quem caiu") + '</h1><p class="lede">' + lede + "</p></div>";
    h += '<div class="threats">';
    open.forEach(function (i, k) {
      if (k === spots && spots > 0) h += '<div class="z4-line" role="separator">Linha do Z4 · ' + plural(spots, "vaga", "vagas") + " em disputa</div>";
      h += threatPlate(i);
    });
    if (!open.length) h += '<p class="note">Ninguém mais corre risco.</p>';
    h += "</div>";
    if (fallen.length) {
      h += '<div class="fallen" aria-label="Já rebaixados">';
      fallen.forEach(function (i) { var id = App.ids[i]; h += '<a class="fallen-item" href="#/time/' + id + '">' + crest(id, "crest-sm", true) + "<b>" + esc(nm(id)) + "</b><span>" + (fem(id) ? "rebaixada" : "rebaixado") + "</span></a>"; });
      h += "</div>";
    }
    if (safeNear.length) {
      h += '<p class="escaped">Fora de perigo, matematicamente: ' + safeNear.sort(function (a, b) { return posOf(App.ids[b], true).pos - posOf(App.ids[a], true).pos; }).map(function (i) { return '<a href="#/time/' + App.ids[i] + '">' + esc(nm(App.ids[i])) + "</a>"; }).join(", ") + ".</p>";
    }
    if (App.base && App.baseRound) h += '<p class="note" style="margin-top:10px">As setas mostram quanto a chance mudou desde o início da rodada ' + App.baseRound + ".</p>";
    h += "</section>";
    h += gamesColumn(live);
    h += "</div>";
    h += decidersSection(open);
    h += z4Section(fallen);
    h += thermoSection(open);
    h += historySection(open);
    return h;
  };

  function threatPlate(i) {
    var L = App.live, id = App.ids[i], row = posOf(id, true), p = L.rel[i], st = statusOf(i);
    var v = verdictLine(id);
    var hot = row.pos > App.ids.length - REL || st === "rel";
    var games = teamRemaining(id);
    var h = '<a class="threat plate' + (hot ? " is-hot" : "") + '" href="#/time/' + id + '" data-flip="t-' + id + '" aria-label="' + esc(nm(id) + ", " + row.pos + "º, " + row.pts + " pontos: " + pctTxt(p, st) + "% de chance de cair. Ver o que precisa.") + '">';
    h += '<div class="pos num">' + row.pos + "</div>" + crest(id);
    // identidade + situação matemática
    h += '<div class="who"><b>' + esc(nm(id)) + '</b><span class="verdict">' + (v ? icon(v.icon) + '<span class="vt">' + esc(v.txt) + "</span>" : '<span class="vt">Calculando cenários…</span>') + "</span></div>";
    // números da campanha (rotulados, alinhados entre as placas) e jogos que faltam
    h += '<div class="info"><dl class="stats">' +
      '<div title="Pontos"><dt>Pts</dt><dd class="num">' + row.pts + "</dd></div>" +
      '<div title="Vitórias (1º critério de desempate)"><dt>V</dt><dd class="num">' + row.w + "</dd></div>" +
      '<div title="Saldo de gols"><dt>SG</dt><dd class="num">' + sgn(row.gd) + "</dd></div></dl>";
    h += '<div class="next"><span class="lbl">' + (games.length ? "Faltam" : "Sem jogos") + "</span>";
    games.forEach(function (m) {
      var home = m.h === id, opp = home ? m.a : m.h, live = m.state === "in";
      var tag = live ? (home ? m.hs + "×" + m.as : m.as + "×" + m.hs) + " · " + (m.minute || 0) + "'" : home ? "casa" : "fora";
      h += '<span class="opp' + (live ? " is-live" : "") + '">' + crest(opp, "crest-sm") + esc(T(opp).abbr) + "<i>" + esc(tag) + "</i></span>";
    });
    h += "</div></div>";
    // chance de cair + variação na rodada
    h += '<div class="chance"><div class="pct num"><span data-sw="p-' + id + '">' + pctTxt(p, st) + "</span><small>%</small></div>" + deltaChip(i) + "</div>";
    h += '<div class="meter strip' + (hot ? " hot" : "") + '"><span style="width:' + Math.max(0, Math.min(100, p * 100)).toFixed(1) + '%"></span></div>';
    return h + "</a>";
  }

  function stakesText(m) {
    var S = matchSummary(m.id);
    if (!S) return "";
    var best = null;
    openTeams().forEach(function (t) {
      var vals = S.cond.map(function (c) { return c[t]; }).filter(function (v) { return v != null; });
      if (vals.length < 2) return;
      var spread = Math.max.apply(null, vals) - Math.min.apply(null, vals);
      if (!best || spread > best.spread) best = { t: t, spread: spread };
    });
    if (!best || best.spread < 0.03) return "";
    var id = App.ids[best.t], c = S.cond;
    if (m.h === id || m.a === id) {
      var w = m.h === id ? 0 : 2, l = m.h === id ? 2 : 0;
      if (c[w][best.t] == null || c[l][best.t] == null) return "";
      return "<b>" + esc(nm(id)) + "</b> cai " + pctTxt(c[w][best.t]) + "% se vencer, " + pctTxt(c[l][best.t]) + "% se perder";
    }
    var vals2 = c.map(function (x) { return x[best.t]; }).filter(function (v) { return v != null; });
    return "<b>" + esc(nm(id)) + "</b>: de " + pctTxt(Math.min.apply(null, vals2)) + "% a " + pctTxt(Math.max.apply(null, vals2)) + "% conforme o resultado";
  }

  // escudo na versão para fundo escuro (contorno claro), direto sobre a coluna
  function crestChip(id) { return crest(id, "crest-sm", true); }
  // nome cheio; no celular vira a sigla ao lado do escudo
  function gName(id, threat) { return '<span class="tn' + (threat ? " is-threat" : "") + '"><span class="full">' + esc(tn(id)) + '</span><span class="ab" aria-hidden="true">' + esc(T(id).abbr) + "</span></span>"; }

  function gamesColumn(liveCount) {
    var rem = remaining(), todayKey = dateKeyFmt.format(new Date());
    var doneToday = allMatches().filter(function (m) { return m.state === "post" && dateKeyFmt.format(new Date(m.date)) === todayKey; });
    var list = doneToday.concat(rem).sort(byDate);
    var threat = {}; openTeams().forEach(function (i) { threat[App.ids[i]] = 1; });
    var h = '<aside class="games" aria-labelledby="t-outros"><h2 class="games-title" id="t-outros">Outros jogos</h2>';
    h += '<p class="games-sub">' + (liveCount ? plural(liveCount, "jogo", "jogos") + " em andamento · atualiza sozinho" : "Placar dos jogos que faltam, atualizado ao vivo") + "</p>";
    // ao vivo e encerrados hoje sempre; dos próximos, dias inteiros até ~6 jogos.
    // No celular, só o primeiro dia de jogos (os demais ficam no link).
    var shown = [], preCount = 0, dayIdx = 0, lastKey = null, full = false;
    list.forEach(function (m) {
      if (m.state !== "pre") { shown.push({ m: m, later: false }); return; }
      var dk = dateKeyFmt.format(new Date(m.date));
      if (dk !== lastKey) { if (preCount >= 6) full = true; dayIdx++; lastKey = dk; }
      if (full) return;
      shown.push({ m: m, later: dayIdx > 1 && preCount >= 3 });
      preCount++;
    });
    var lastRound = null, lastDay = null;
    shown.forEach(function (it) {
      var m = it.m, lat = it.later ? " later" : "";
      var r = App.round[m.id], d = brDay(m.date);
      if (r !== lastRound) { h += '<h3 class="day' + lat + '" style="color:var(--on-board)">Rodada ' + r + "</h3>"; lastRound = r; lastDay = null; }
      if (d !== lastDay) { h += '<div class="day' + lat + '">' + esc(d) + "</div>"; lastDay = d; }
      var sb = liveScoreBits(m), st = stakesText(m);
      h += '<div class="g' + (m.state === "in" ? " is-live" : "") + lat + '">';
      h += '<span class="t h">' + gName(m.h, threat[m.h]) + crestChip(m.h) + "</span>" + sb.h + '<span class="x">×</span>' + sb.a + '<span class="t">' + crestChip(m.a) + gName(m.a, threat[m.a]) + "</span>";
      h += '<div class="meta">';
      if (m.state === "in") h += '<span class="live">' + (m.status === "STATUS_HALFTIME" ? "Intervalo" : (m.minute || 0) + "'") + "</span>";
      else if (m.state === "post") h += "<span>Encerrado</span>";
      else h += "<span>" + esc(brTime(m.date)) + (m.postponed ? " · adiado" : "") + "</span>";
      if (st) h += '<span class="stakes">' + st + "</span>";
      h += "</div></div>";
    });
    if (!list.length) h += '<p class="games-sub">Não há mais jogos.</p>';
    else h += '<a class="games-all" href="#/jogos">Ver ' + (rem.length === 1 ? "o jogo que falta" : "os " + rem.length + " jogos que faltam") + icon("back") + "</a>";
    return h + "</aside>";
  }

  function decidersSection(open) {
    var L = App.live;
    var ms = L.matches.filter(function (x) { return x.leverage > 0.004; }).sort(function (a, b) { return b.leverage - a.leverage; }).slice(0, 6);
    if (!ms.length) return "";
    var h = '<section class="section" aria-labelledby="t-decide"><div class="section-head"><h2 class="h2" id="t-decide">Os jogos que decidem</h2><p>Chance de cair de cada clube conforme o resultado. Em destaque, o melhor resultado para cada um.</p></div><div class="grid-3">';
    ms.forEach(function (x) {
      var m = App.store.matches[x.id];
      var aff = open.map(function (t) {
        var vals = x.cond.map(function (c) { return c[t]; }).filter(function (v) { return v != null; });
        return { t: t, spread: vals.length ? Math.max.apply(null, vals) - Math.min.apply(null, vals) : 0 };
      }).filter(function (a) { return a.spread >= 0.01; }).sort(function (a, b) { return b.spread - a.spread; }).slice(0, 3);
      if (!aff.length) return;
      h += '<div class="decider plate"><div class="decider-head"><b>' + esc(nm(m.h)) + " × " + esc(nm(m.a)) + "</b><span>" + esc(brDay(m.date) + " · " + brTime(m.date)) + "</span></div>";
      h += '<table><thead><tr><th scope="col">Cai?</th><th scope="col">' + esc(T(m.h).abbr) + ' vence</th><th scope="col">Empate</th><th scope="col">' + esc(T(m.a).abbr) + " vence</th></tr></thead><tbody>";
      aff.forEach(function (a) {
        var vals = x.cond.map(function (c) { return c[a.t]; });
        var mn = Math.min.apply(null, vals.filter(function (v) { return v != null; })), mx = Math.max.apply(null, vals.filter(function (v) { return v != null; }));
        h += '<tr><th scope="row" style="text-align:left;font:700 16px var(--f-cond);text-transform:uppercase;color:var(--ink)">' + esc(nm(App.ids[a.t])) + "</th>";
        vals.forEach(function (v) { h += "<td" + (v === mn ? ' class="best"' : "") + ">" + (v == null ? "–" : v === mx ? '<span class="bad">' + pctTxt(v) + "%</span>" : pctTxt(v) + "%") + "</td>"; });
        h += "</tr>";
      });
      h += '<tr><th scope="row" style="text-align:left;color:var(--ink-3);font-weight:600">Probabilidade</th>' + x.p.map(function (v) { return '<td style="color:var(--ink-3);font-weight:500">' + Math.round(v * 100) + "%</td>"; }).join("") + "</tr>";
      h += "</tbody></table></div>";
    });
    return h + "</div></section>";
  }

  function z4Section(fallen) {
    var L = App.live, fall = {}; fallen.forEach(function (i) { fall[i] = 1; });
    var sets = {};
    L.z4.forEach(function (z) {
      var rest = z.teams.filter(function (i) { return !fall[i]; });
      var key = rest.join(",");
      sets[key] = (sets[key] || 0) + z.p;
    });
    var list = Object.keys(sets).filter(function (k) { return k; }).map(function (k) { return { teams: k.split(",").map(Number), p: sets[k] }; }).sort(function (a, b) { return b.p - a.p; }).slice(0, 6);
    if (list.length < 2) return "";
    var h = '<section class="section" aria-labelledby="t-junto"><div class="section-head"><h2 class="h2" id="t-junto">Quem cai junto?</h2><p>As combinações mais prováveis para as vagas que restam no Z4' + (fallen.length ? ", além " + (fallen.length > 1 ? "dos já rebaixados" : deNm(App.ids[fallen[0]])) : "") + ".</p></div>";
    h += '<div class="plate panel">';
    list.forEach(function (z) {
      h += '<div class="z4set"><div class="names">' + z.teams.map(function (i) { return esc(nm(App.ids[i])); }).join("<i>+</i>") + '</div><div class="p num">' + pctTxt(z.p) + '<small style="font-size:.5em">%</small></div>' + meter(z.p, false) + "</div>";
    });
    return h + '<p class="panel-sub" style="margin-top:10px">Estimativa em ' + L.N.toLocaleString("pt-BR") + " simulações do restante do campeonato.</p></div></section>";
  }

  function historySection(open) {
    var H = App.history;
    if (!H || !H.rounds || !H.rounds.length || !open.length) return H && H.pending ? '<section class="section"><div class="section-head"><h2 class="h2">Como a chance mudou</h2><p>Recalculando rodada a rodada…</p></div></section>' : "";
    var h = '<section class="section" aria-labelledby="t-hist"><div class="section-head"><h2 class="h2" id="t-hist">Como a chance mudou</h2><p>Chance de cair recalculada ao fim de cada rodada, com o que se sabia naquele momento. Mesma escala para todos.</p></div><div class="multiples">';
    open.forEach(function (i) {
      var pts = H.rounds.map(function (r, k) { return { x: k, v: r.rel[i], label: "Após a rodada " + r.round + ": " + pctFull(r.rel[i]) }; });
      pts.push({ x: pts.length, v: App.live.rel[i], label: "Agora: " + pctFull(App.live.rel[i]) });
      h += '<div class="mult plate"><div class="mult-head"><b>' + esc(nm(App.ids[i])) + '</b><span class="num">' + pctTxt(App.live.rel[i], statusOf(i)) + '<small style="font-size:.5em">%</small></span></div>';
      h += C.chanceLine(pts, { hot: posOf(App.ids[i], true).pos > App.ids.length - REL, xFirst: "R" + H.rounds[0].round, xLast: "agora", aria: "Chance de cair " + deNm(App.ids[i]) + " por rodada" }) + "</div>";
    });
    return h + "</div></section>";
  }

  function thermoSection(open) {
    var P = App.thermo.points;
    if (!P || P.length < 2 || !open.length) return "";
    var h = '<section class="section" aria-labelledby="t-termo"><div class="section-head"><h2 class="h2" id="t-termo">Termômetro de hoje</h2><p>Como cada gol mexeu na chance de cair, registrado neste navegador ao longo do dia. Traços âmbar marcam os gols.</p></div><div class="multiples">';
    var t0 = P[0].t, t1 = P[P.length - 1].t;
    open.forEach(function (i) {
      var id = App.ids[i];
      var pts = P.filter(function (p) { return p.rel[id] != null; }).map(function (p) { return { x: p.t, v: p.rel[id], label: brTime(new Date(p.t).toISOString()) + ": " + pctFull(p.rel[id]) }; });
      if (pts.length < 2) return;
      h += '<div class="mult plate"><div class="mult-head"><b>' + esc(nm(id)) + '</b><span class="num">' + pctTxt(App.live.rel[i]) + '<small style="font-size:.5em">%</small></span></div>';
      h += C.chanceLine(pts, { hot: posOf(id, true).pos > App.ids.length - REL, xFirst: brTime(new Date(t0).toISOString()), xLast: brTime(new Date(t1).toISOString()), events: App.thermo.events.map(function (e) { return { x: e.t, label: e.label }; }) }) + "</div>";
    });
    return h + "</div></section>";
  }

  // ---------- tela: tabela ----------
  VIEWS.tabela = function () {
    var L = App.live, live = App.tableMode === "live";
    var rows = (live ? App.liveTable : App.table).slice();
    var liveIds = {}; liveMatches().forEach(function (m) { liveIds[m.h] = m; liveIds[m.a] = m; });
    var hasLive = liveMatches().length > 0;
    var sortKey = App.tableSort;
    if (sortKey === "rel" && L) rows.sort(function (a, b) { return L.rel[b.i] - L.rel[a.i] || a.pos - b.pos; });
    if (sortKey === "exp" && L) rows.sort(function (a, b) { return L.expPts[b.i] - L.expPts[a.i]; });
    var h = '<div class="section-head" style="margin-bottom:20px"><div><h1 class="h1">Tabela</h1><p class="lede">Brasileirão Série A ' + App.store.season + " · rodada " + currentRound() + " de " + totalRounds() + ". A linha vermelha separa o Z4.</p></div></div>";
    h += '<div class="table-tools">';
    h += '<div class="seg" role="group" aria-label="Situação"><button data-tmode="oficial" aria-pressed="' + !live + '">Oficial</button><button data-tmode="live" aria-pressed="' + live + '"' + (hasLive ? "" : ' title="Sem jogos em andamento agora"') + ">Ao vivo" + (hasLive ? " (" + liveMatches().length + ")" : "") + "</button></div>";
    h += '<div class="seg" role="group" aria-label="Visão"><button data-tview="chances" aria-pressed="' + (App.tableView === "chances") + '">Chances</button><button data-tview="mapa" aria-pressed="' + (App.tableView === "mapa") + '">Mapa de posições</button></div>';
    h += "</div>";
    if (App.tableView === "mapa") return h + heatTable(rows);
    h += '<div class="table-wrap"><table class="tbl"><caption class="sr">Classificação com chance de rebaixamento</caption><thead><tr>';
    function sh(k, label, cls) { return '<th class="' + (cls || "") + '" scope="col"' + (App.tableSort === k ? ' aria-sort="descending"' : "") + '><button data-tsort="' + k + '">' + label + "</button></th>"; }
    h += sh("pos", "#", "l") + '<th class="l" scope="col">Clube</th><th scope="col">P</th><th scope="col">J</th><th scope="col">V</th><th scope="col">E</th><th scope="col">D</th><th scope="col">GP</th><th scope="col">GC</th><th scope="col">SG</th><th scope="col">Últimos 5</th>' + sh("exp", "Pts previstos") + sh("rel", "Chance de cair", "l");
    h += "</tr></thead><tbody>";
    rows.forEach(function (r, k) {
      if (sortKey === "pos" && k === rows.length - REL) h += '<tr class="z4-break" aria-hidden="true"><td colspan="13"><div></div></td></tr>';
      var st = statusOf(r.i), p = L ? L.rel[r.i] : null, lm = live && liveIds[r.id];
      h += '<tr class="' + (r.pos > rows.length - REL ? "in-z4" : "") + '" data-flip="r-' + r.id + '">';
      h += '<td class="pos">' + r.pos + "</td>";
      h += '<td class="club l"><a href="#/time/' + r.id + '">' + crest(r.id, "crest-sm") + "<span>" + esc(nm(r.id)) + "</span></a>" + (lm ? '<span class="live-chip">' + lm.hs + "×" + lm.as + " " + (lm.minute || "") + "'</span>" : "") + "</td>";
      h += '<td class="pts">' + r.pts + "</td><td>" + r.pl + "</td><td>" + r.w + "</td><td>" + r.d + "</td><td>" + r.l + "</td><td>" + r.gf + "</td><td>" + r.ga + "</td><td>" + sgn(r.gd) + "</td>";
      h += '<td><span class="form" aria-label="Últimos 5 jogos">' + formOf(r.id).map(function (f) { return '<i class="' + f.r + '" title="' + esc(nm(f.m.h) + " " + f.m.hs + "×" + f.m.as + " " + nm(f.m.a)) + '">' + f.r + "</i>"; }).join("") + "</span></td>";
      h += "<td>" + (L ? L.expPts[r.i].toFixed(1).replace(".", ",") : "–") + "</td>";
      var tag = st === "safe" ? '<span class="status-tag safe">' + icon("check") + "Salvo</span>" : st === "rel" ? '<span class="status-tag rel">' + icon("x") + "Caiu</span>" : null;
      h += '<td class="rel l"><div class="relcell">' + (tag || meter(p || 0, r.pos > rows.length - REL)) + '<span class="num">' + (tag || p == null ? "" : pctTxt(p, st) + "%") + "</span></div></td>";
      h += "</tr>";
    });
    h += "</tbody></table></div>";
    h += '<p class="note" style="margin-top:12px">Pts previstos: média de pontos ao fim do campeonato nas simulações. “Salvo” e “Caiu” são certezas matemáticas; os percentuais são estimativas do modelo.</p>';
    return h;
  };
  function heatTable(rows) {
    var L = App.live; if (!L) return loadingHtml();
    var n = App.ids.length, relFrom = n - REL;
    var h = '<div class="table-wrap"><table class="heat"><caption class="sr">Probabilidade de cada posição final</caption><thead><tr><th class="l" scope="col">Clube</th>';
    for (var p = 0; p < n; p++) { if (p === relFrom) h += '<th class="zsep" aria-hidden="true"></th>'; h += '<th scope="col">' + (p + 1) + "º</th>"; }
    h += "</tr></thead><tbody>";
    rows.forEach(function (r) {
      h += '<tr><th scope="row" class="club" style="background:var(--plate);color:var(--ink);text-align:left;padding:0 10px;font:700 15px var(--f-cond);text-transform:uppercase;white-space:nowrap">' + esc(nm(r.id)) + "</th>";
      for (var p = 0; p < n; p++) {
        if (p === relFrom) h += '<td class="zsep" aria-hidden="true"></td>';
        var v = L.pos[r.i][p], c = C.heat(v);
        h += '<td class="cell" style="background:' + (v > 0 ? c.bg : "var(--board-2)") + ";color:" + c.fg + '" data-tip="' + esc(nm(r.id) + " em " + (p + 1) + "º: " + pctFull(v)) + '">' + (v >= 0.01 ? Math.round(v * 100) : "") + "</td>";
      }
      h += "</tr>";
    });
    h += '</tbody></table></div><div class="legend"><span>Chance de terminar em cada posição:</span><span class="ramp" aria-hidden="true">' + C.RAMP.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join("") + '</span><span>de quase 0 a 100%</span><span class="sw"><i style="background:var(--z4)"></i>Linha do Z4</span></div>';
    return h;
  }

  // ---------- tela: jogos ----------
  VIEWS.jogos = function () {
    var rem = remaining(), L = App.live;
    var h = '<div class="section-head"><div><h1 class="h1">Jogos que faltam</h1><p class="lede">' + plural(rem.length, "jogo", "jogos") + ". Probabilidades do modelo para cada resultado e o peso de cada jogo na briga contra a queda.</p></div></div>";
    var byRound = {};
    rem.forEach(function (m) { (byRound[App.round[m.id]] = byRound[App.round[m.id]] || []).push(m); });
    Object.keys(byRound).sort(function (a, b) { return a - b; }).forEach(function (r) {
      h += '<h2 class="h2" style="margin:36px 0 14px">Rodada ' + r + '</h2><div class="match-list">';
      byRound[r].forEach(function (m) { h += matchRow(m, L); });
      h += "</div>";
    });
    var done = allMatches().filter(function (m) { return m.state === "post"; }).sort(byDate).reverse().slice(0, 10);
    h += '<h2 class="h2" style="margin:56px 0 14px">Últimos resultados</h2><div class="match-list">';
    done.forEach(function (m) { h += matchRow(m, null); });
    return h + "</div>";
  };
  function matchRow(m, L) {
    var x = L ? matchSummary(m.id) : null, xg = L && L.remXg ? L.remXg.filter(function (r) { return r.id === m.id; })[0] : null;
    var score = m.state !== "pre" && m.hs != null;
    var h = '<div class="match plate' + (m.state === "in" ? " is-live" : "") + '">';
    h += '<div class="when"><b>' + esc(brDay(m.date)) + "</b>" + esc(m.state === "in" ? (m.minute || 0) + "' · ao vivo" : m.state === "post" ? "Encerrado" : brTime(m.date)) + "</div>";
    h += '<div><div class="teams"><a class="side h" href="#/time/' + m.h + '"><span>' + esc(tn(m.h)) + "</span>" + crest(m.h, "crest-sm") + '</a><div class="sc"><b class="num' + (score ? "" : " empty") + '">' + (score ? m.hs : "–") + '</b><b class="num' + (score ? "" : " empty") + '">' + (score ? m.as : "–") + '</b></div><a class="side" href="#/time/' + m.a + '">' + crest(m.a, "crest-sm") + "<span>" + esc(tn(m.a)) + "</span></a></div>";
    if (m.venue) h += '<div class="xg">' + esc(m.venue) + (xg ? " · gols esperados " + xg.xgH.toFixed(1).replace(".", ",") + " × " + xg.xgA.toFixed(1).replace(".", ",") : "") + "</div>";
    h += "</div>";
    if (x) {
      h += "<div>" + vedBar(x.p, m) + "</div>";
      var lv = x.leverage * 100, lvTxt = lv >= 15 ? "Decisivo" : lv >= 5 ? "Importante" : lv >= 1 ? "Pouco peso" : "Sem peso";
      h += '<div class="lev" data-tip="' + esc("Em média, o resultado deste jogo move " + lv.toFixed(1).replace(".", ",") + " pontos percentuais nas chances de queda somadas de todos os clubes.") + '"><b>' + lvTxt + "</b>para o Z4</div>";
    }
    return h + "</div>";
  }
  function vedBar(p, m) {
    var lab = ["", "", ""];
    p.forEach(function (v, k) { lab[k] = v >= 0.12 ? Math.round(v * 100) + "%" : ""; });
    return '<div class="ved" role="img" aria-label="' + esc(nm(m.h) + " vence " + Math.round(p[0] * 100) + "%, empate " + Math.round(p[1] * 100) + "%, " + nm(m.a) + " vence " + Math.round(p[2] * 100) + "%") + '">' +
      '<span class="vh" style="flex:' + p[0] + '" data-tip="' + esc(nm(m.h) + " vence: " + pctFull(p[0])) + '">' + lab[0] + '</span><span class="vd" style="flex:' + p[1] + '" data-tip="Empate: ' + esc(pctFull(p[1])) + '">' + lab[1] + '</span><span class="va" style="flex:' + p[2] + '" data-tip="' + esc(nm(m.a) + " vence: " + pctFull(p[2])) + '">' + lab[2] + "</span></div>" +
      '<div class="ved-l"><span>' + esc(T(m.h).abbr) + "</span><span>empate</span><span>" + esc(T(m.a).abbr) + "</span></div>";
  }

  // ---------- tela: simulador ----------
  function loadLocks() { try { return JSON.parse(localStorage.getItem("vc-locks") || "{}") || {}; } catch (e) { return {}; } }
  function saveLocks() {
    var clean = {};
    for (var k in App.locks) if (App.store.matches[k] && App.store.matches[k].state !== "post") clean[k] = App.locks[k];
    App.locks = clean;
    try { localStorage.setItem("vc-locks", JSON.stringify(clean)); } catch (e) { }
  }
  function locksToParam() {
    return Object.keys(App.locks).map(function (k) { var l = App.locks[k]; return k + ":" + (l.hs != null ? l.hs + "-" + l.as : "MEV"[l.o]); }).join(",");
  }
  function readLocksFromHash(q) {
    var m = /(?:^|&)p=([^&]*)/.exec(q || "");
    if (!m) return;
    var locks = {};
    decodeURIComponent(m[1]).split(",").forEach(function (part) {
      var kv = part.split(":"); if (kv.length !== 2 || !App.store.matches[kv[0]]) return;
      var sc = /^(\d+)-(\d+)$/.exec(kv[1]);
      if (sc) locks[kv[0]] = { hs: +sc[1], as: +sc[2] };
      else if ("MEV".indexOf(kv[1]) >= 0 && kv[1]) locks[kv[0]] = { o: "MEV".indexOf(kv[1]) };
    });
    App.locks = locks; saveLocks();
  }

  VIEWS.simulador = function () {
    var rem = remaining();
    var h = '<div class="sim"><div class="sim-main">';
    h += '<h1 class="h1">Monte a reta final</h1><p class="lede">Escolha quem vence cada jogo (ou cravar o placar). Os jogos sem palpite seguem o modelo, e a chance de cada clube cair é recalculada na hora.</p>';
    h += '<div class="sim-tools"><button class="btn" data-act="fill">' + icon("fill") + "Preencher com o mais provável</button>";
    h += '<button class="btn ghost" data-act="clear"' + (Object.keys(App.locks).length ? "" : " disabled") + ">" + icon("reset") + "Limpar palpites</button>";
    h += '<button class="btn ghost" data-act="share">' + icon("link") + "Copiar link do cenário</button>";
    if (liveMatches().length) h += '<button class="btn ghost" data-act="fix-live">' + icon("pin") + "Fixar placares ao vivo</button>";
    h += "</div>";
    if (!rem.length) return h + '<p class="note">Não há mais jogos para simular.</p></div></div>';
    var byRound = {};
    rem.forEach(function (m) { (byRound[App.round[m.id]] = byRound[App.round[m.id]] || []).push(m); });
    var rounds = Object.keys(byRound).map(Number).sort(function (a, b) { return a - b; });
    if (rounds.length > 2) {
      if (App.simRound == null || rounds.indexOf(App.simRound) < 0) App.simRound = rounds[0];
      h += '<div class="seg" role="group" aria-label="Rodada" style="margin-bottom:14px;flex-wrap:wrap">' + rounds.map(function (r) { return '<button data-sround="' + r + '" aria-pressed="' + (r === App.simRound) + '">R' + r + "</button>"; }).join("") + "</div>";
      rounds = [App.simRound];
    }
    if (rounds.length === 2) h += '<div class="seg half-tabs" role="group" aria-label="Rodada">' + rounds.map(function (r, k) { return '<button data-half="' + k + '" aria-pressed="' + (App.simHalf === k) + '">Rodada ' + r + "</button>"; }).join("") + "</div>";
    h += '<div class="halves' + (rounds.length === 1 ? " one" : "") + '" data-show="' + App.simHalf + '">';
    rounds.forEach(function (r) {
      var list = byRound[r], set = list.filter(function (m) { return App.locks[m.id]; }).length;
      h += '<section class="half" aria-label="Rodada ' + r + '"><h2 class="half-title">Rodada ' + r + "<span>" + set + " de " + list.length + " com palpite</span></h2>";
      list.forEach(function (m) { h += pickRow(m); });
      h += "</section>";
    });
    h += "</div></div>";
    h += '<aside class="sim-side" id="sim-side" aria-live="polite">' + simSideHtml() + "</aside></div>";
    return h;
  };
  function pickRow(m) {
    var lock = App.locks[m.id], x = matchSummary(m.id), mp = x ? x.modelP || x.p : [1 / 3, 1 / 3, 1 / 3];
    var sel = lock ? (lock.hs != null ? E.outcomeOf(lock.hs, lock.as) : lock.o) : -1;
    var labels = [T(m.h).abbr, "E", T(m.a).abbr], names = ["Vitória " + deNm(m.h), "Empate", "Vitória " + deNm(m.a)];
    var h = '<div class="pick' + (m.state === "in" ? " is-live" : "") + (lock ? " is-locked" : "") + '" data-flip="pk-' + m.id + '">';
    h += '<div class="pick-row"><div class="pick-team h"><span>' + esc(tn(m.h)) + "</span>" + crest(m.h, "crest-sm") + "</div>";
    h += '<div class="pick-btns" role="group" aria-label="' + esc(nm(m.h) + " × " + nm(m.a)) + '">';
    for (var o = 0; o < 3; o++) h += '<button data-pick="' + m.id + ":" + o + '" aria-pressed="' + (sel === o) + '" aria-label="' + esc(names[o] + " (modelo: " + Math.round(mp[o] * 100) + "%)") + '">' + esc(labels[o]) + '<span class="pp">' + Math.round(mp[o] * 100) + "%</span></button>";
    h += "</div>";
    h += '<div class="pick-team">' + crest(m.a, "crest-sm") + "<span>" + esc(tn(m.a)) + "</span></div></div>";
    h += '<div class="pick-foot"><span>' + esc(brDay(m.date) + " · " + (m.state === "in" ? "ao vivo " + m.hs + "×" + m.as + " (" + (m.minute || 0) + "')" : brTime(m.date))) + "</span>";
    if (App.scoreOpen[m.id] || (lock && lock.hs != null)) {
      h += '<span class="score-in"><input inputmode="numeric" maxlength="2" aria-label="Gols ' + esc(deNm(m.h)) + '" data-score="' + m.id + ':h" value="' + (lock && lock.hs != null ? lock.hs : "") + '"><span>×</span><input inputmode="numeric" maxlength="2" aria-label="Gols ' + esc(deNm(m.a)) + '" data-score="' + m.id + ':a" value="' + (lock && lock.as != null ? lock.as : "") + '"></span>';
    } else h += '<button data-act="score" data-id="' + m.id + '">Cravar placar</button>';
    h += "</div></div>";
    return h;
  }
  function simSideHtml() {
    var R = App.sim, nLocks = Object.keys(App.locks).length, total = remaining().length;
    var h = '<div class="plate"><h2 class="h3">Com os seus palpites</h2><p class="panel-sub">' + nLocks + " de " + total + " jogos definidos" + (App.simBusy ? " · calculando…" : "") + "</p>";
    if (!R) return h + loadingHtml("Calculando…").replace("loading", "loading\" style=\"padding:30px 0;color:var(--ink-2)") + "</div>";
    var n = App.ids.length, list = [];
    for (var i = 0; i < n; i++) {
      var ms = R.math ? R.math[i] : null;
      if (R.rel[i] > 0 || (ms && ms.status !== "safe")) list.push(i);
    }
    list.sort(function (a, b) { return R.rel[b] - R.rel[a]; });
    h += '<table class="proj"><thead><tr><th class="l" scope="col">Quem cai</th><th scope="col">Chance</th><th scope="col">Agora</th></tr></thead><tbody>';
    list.forEach(function (i, k) {
      var ms = R.math ? R.math[i] : null, st = ms ? ms.status : "open", id = App.ids[i];
      h += "<tr" + (k === REL ? ' class="zbreak"' : "") + '><td class="l">' + esc(nm(id)) + (st === "rel" ? ' <span class="status-tag rel">' + icon("x") + "Caiu</span>" : st === "safe" ? ' <span class="status-tag safe">' + icon("check") + "Salvo</span>" : "") + "</td>";
      h += '<td class="' + (k < REL ? "hot" : "") + '"><span class="num">' + pctTxt(R.rel[i], st) + '%</span></td><td style="color:var(--ink-3)">' + (App.live ? pctTxt(App.live.rel[i], statusOf(i)) + "%" : "–") + "</td></tr>";
    });
    h += "</tbody></table>";
    h += '<h2 class="h3" style="margin-top:26px">Tabela projetada</h2><p class="panel-sub">Ordem pela média de pontos nas simulações.</p>';
    var order = App.ids.map(function (id, i) { return i; }).sort(function (a, b) { return R.expPts[b] - R.expPts[a]; });
    h += '<table class="proj"><thead><tr><th scope="col">#</th><th class="l" scope="col">Clube</th><th scope="col">Pts</th><th scope="col">Cai</th></tr></thead><tbody>';
    order.forEach(function (i, k) {
      var ms = R.math ? R.math[i] : null;
      h += "<tr" + (k === n - REL ? ' class="zbreak"' : "") + "><td>" + (k + 1) + '</td><td class="l">' + esc(nm(App.ids[i])) + "</td><td>" + R.expPts[i].toFixed(1).replace(".", ",") + "</td><td>" + pctTxt(R.rel[i], ms ? ms.status : "open") + "%</td></tr>";
    });
    return h + "</tbody></table></div>";
  }
  function renderSimSide() { var el = document.getElementById("sim-side"); if (el) el.innerHTML = simSideHtml(); }
  AFTER.simulador = function () { if (!App.sim && !App.simBusy) computeSim(); };

  // ---------- tela: o que o clube precisa ----------
  VIEWS.time = function (r) {
    var id = r.id, i = idxOf(id), L = App.live, a = App.analyses[id], row = posOf(id, true), st = statusOf(i);
    ensureAnalysis(id);
    var p = L ? L.rel[i] : null;
    var h = '<a class="back" href="#/">' + icon("back") + "Quem vai cair</a>";
    h += '<section class="club-hero plate" aria-labelledby="t-club">' + crest(id, "crest-lg");
    h += '<div><h1 class="h1" id="t-club">O que ' + esc(oNm(id)) + " precisa para não cair?</h1>";
    h += '<p class="lede">' + heroSentence(id, a, st) + "</p></div>";
    h += '<div class="big"><span class="num' + (row.pos > App.ids.length - REL || st === "rel" ? " hot" : "") + '" data-sw="big-' + id + '">' + (p == null ? "–" : pctTxt(p, st) + '<small style="font-size:.5em">%</small>') + "</span><span class=\"cap\">chance de cair · estimativa</span></div></section>";
    h += '<p class="note" style="margin-top:12px">' + row.pos + "º lugar · " + row.pts + " pontos · " + row.w + " vitórias · saldo " + sgn(row.gd) + " · " + row.gf + " gols pró. Desempate: pontos, vitórias, saldo, gols pró e confronto direto.</p>";
    h += ownGamesBlock(id);
    if (st === "safe" || st === "rel") h += secadorBlock(id) + posBlock(id);
    else if (!a) h += '<div class="section">' + loadingHtml("Enumerando todas as combinações de resultados…") + "</div>";
    else if (a.tooMany) h += '<section class="section"><div class="plate panel"><p class="panel-title">Ainda falta muito campeonato</p><p class="panel-sub">Com ' + a.vars + " jogos que importam, as combinações passam de bilhões. A análise exata liga nas últimas rodadas; por enquanto, valem as chances e o secador abaixo.</p></div></section>" + secadorBlock(id) + posBlock(id);
    else h += scenariosBlock(id, a) + secadorBlock(id) + posBlock(id);
    return h;
  };
  function heroSentence(id, a, st) {
    if (st === "rel") return "<strong>Não tem mais jeito.</strong> Mesmo vencendo tudo, termina no Z4 em qualquer combinação de resultados.";
    if (st === "safe") return "<strong>Pode respirar.</strong> Está salvo em qualquer combinação de resultados que ainda faltam.";
    if (!a) return "Calculando todas as combinações de resultados…";
    if (a.tooMany) return "Ainda há jogos demais para listar cenário por cenário.";
    var s = selfSummary(a), L = App.live, i = idxOf(id);
    var txt;
    if (s.guarantee != null) txt = "<strong>Depende só de si.</strong> Com " + plural(s.guarantee, "ponto", "pontos") + " está salvo, aconteça o que acontecer nos outros jogos.";
    else if (s.anySafe) txt = "<strong>Depende só de si:</strong> " + esc(s.safeLabels.join("; ").toLowerCase()) + " e está salvo.";
    else txt = "<strong>Precisa de ajuda.</strong> Nem vencendo todos os jogos garante: depende também dos rivais.";
    var allW = a.combos[0] && L && L.own[i] && L.own[i].combos[0];
    if (!s.anySafe && allW && allW.n) txt += " Vencendo tudo, escapa em " + pctTxt(1 - allW.rel) + "% das simulações.";
    txt += " Analisamos " + a.totalScenarios.toLocaleString("pt-BR") + " combinações de resultados dos jogos que mexem com " + oNm(id) + ".";
    return txt;
  }
  function ownGamesBlock(id) {
    var games = teamRemaining(id);
    if (!games.length) return "";
    var h = '<section class="section" style="margin-top:40px" aria-labelledby="t-jogos"><div class="section-head"><h2 class="h2" id="t-jogos">Os jogos ' + esc(deNm(id)) + '</h2></div><div class="match-list">';
    games.forEach(function (m) { h += matchRow(m, App.live); });
    return h + "</div></section>";
  }
  function scenariosBlock(id, a) {
    var L = App.live, i = idxOf(id), k = a.ownMatches.length;
    var combos = a.combos;
    var sel = App.teamCell[id];
    if (sel == null || !combos[sel]) {
      var best = -1, bw = -1;
      combos.forEach(function (c, ci) { if ((c.verdict === "mixed" || c.verdict === "saldo") && c.weight > bw) { bw = c.weight; best = ci; } });
      if (best < 0) combos.forEach(function (c, ci) { if (c.weight > bw) { bw = c.weight; best = ci; } });
      sel = best;
    }
    var h = '<section class="section" aria-labelledby="t-cen"><div class="section-head"><h2 class="h2" id="t-cen">Cenário por cenário</h2><p>Cada quadro é uma combinação dos resultados ' + esc(deNm(id)) + ". Toque para ver o que precisa acontecer nos outros jogos.</p></div>";
    var oppName = function (mid) { var m = App.store.matches[mid]; return m.h === id ? m.a : m.h; };
    var verbs = ["Vence", "Empata", "Perde"];
    function cellHtml(ci) {
      var c = combos[ci], mcRow = L && L.own[i] ? L.own[i].combos[ci] : null;
      var vlab = c.verdict === "safe" ? "Salvo" : c.verdict === "rel" ? "Cai" : "Depende", ic = c.verdict === "safe" ? "check" : c.verdict === "rel" ? "x" : "half";
      var det = c.verdict === "safe" ? "em qualquer cenário" : c.verdict === "rel" ? "em qualquer cenário" : mcRow && mcRow.n ? "escapa em " + pctTxt(1 - mcRow.rel) + "%" : "depende dos rivais";
      return '<button class="cell-btn v-' + c.verdict + '" data-cell="' + id + ":" + ci + '" aria-pressed="' + (ci === sel) + '" aria-label="' + esc(ownLabel(a, c) + ": " + vlab + ", " + det) + '"><span class="v">' + icon(ic) + vlab + '</span><span class="d">' + esc(det) + '</span><span class="mc">' + plural(c.pts, "ponto", "pontos") + "</span></button>";
    }
    if (k === 2) {
      var o1 = oppName(a.ownMatches[0]), o2 = oppName(a.ownMatches[1]);
      h += '<div class="own-grid k2"><div></div>';
      for (var c2 = 0; c2 < 3; c2++) h += '<div class="axis col">' + verbs[c2] + (c2 === 0 ? " " + esc(oNm(o2)) : c2 === 1 ? " " + esc(comNm(o2)) : " " + esc(paraNm(o2))) + "</div>";
      for (var r1 = 0; r1 < 3; r1++) {
        h += '<div class="axis">' + verbs[r1] + " " + esc(r1 === 0 ? oNm(o1) : r1 === 1 ? comNm(o1) : paraNm(o1)) + "</div>";
        for (c2 = 0; c2 < 3; c2++) h += cellHtml(r1 + 3 * c2);
      }
      h += "</div>";
    } else if (k === 1) {
      h += '<div class="own-grid k1">';
      for (var c1 = 0; c1 < 3; c1++) h += cellHtml(c1);
      h += "</div>";
    } else {
      h += '<div class="own-grid" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr))">';
      combos.forEach(function (c, ci) { h += cellHtml(ci).replace('<span class="mc">', '<span class="mc">' + esc(ownLabel(a, c)) + " · "); });
      h += "</div>";
    }
    h += comboDetail(id, a, sel);
    return h + "</section>";
  }
  function litText(mid, mask, rivals) {
    var m = App.store.matches[mid], hR = rivals[m.h], aR = rivals[m.a], X, Y, xHome;
    if (hR && !aR) { X = m.h; Y = m.a; xHome = true; }
    else if (aR && !hR) { X = m.a; Y = m.h; xHome = false; }
    else if (mask === 4 || mask === 3) { X = m.a; Y = m.h; xHome = false; }
    else { X = m.h; Y = m.a; xHome = true; }
    var win = xHome ? 1 : 4, lose = xHome ? 4 : 1;
    var x = "<b>" + esc(nm(X)) + "</b> ";
    if (mask === win) return x + "vence " + esc(oNm(Y));
    if (mask === 2) return x + "empata " + esc(comNm(Y));
    if (mask === lose) return x + "perde " + esc(paraNm(Y));
    if (mask === (win | 2)) return x + "não perde " + esc(paraNm(Y));
    if (mask === (lose | 2)) return x + "não vence " + esc(oNm(Y));
    return x + "× " + esc(nm(Y)) + " não termina empatado";
  }
  function cubeText(cube, vars, rivals) {
    var lits = [];
    cube.masks.forEach(function (mk, j) { if (mk !== 7) lits.push(litText(vars[j], mk, rivals)); });
    if (!lits.length) return "qualquer resultado nos outros jogos";
    return lits.map(function (l, k) { return '<span class="lit">' + (k ? '<span class="and">e</span>' : "") + l + "</span>"; }).join("");
  }
  function comboDetail(id, a, ci) {
    var c = a.combos[ci];
    if (!c) return "";
    var rivals = {}; a.rivals.forEach(function (x) { rivals[App.ids[x]] = 1; });
    var title = "Se " + oNm(id) + " " + ownLabel(a, c).replace(/^./, function (s) { return s.toLowerCase(); });
    var h = '<div class="cond-wrap">';
    h += '<div class="conds plate"><h3 class="panel-title">' + esc(title) + "</h3>";
    if (c.verdict === "safe") h += '<p class="empty">Está salvo em todas as ' + c.total.toLocaleString("pt-BR") + " combinações dos outros jogos. Não precisa olhar o placar de ninguém.</p></div>";
    else if (c.verdict === "rel") h += '<p class="empty">Cai em todas as ' + c.total.toLocaleString("pt-BR") + " combinações dos outros jogos.</p></div>";
    else {
      var w = c.weight || 1;
      var sc = c.safeCubes, dc = c.saldoCubes;
      h += '<p class="panel-sub">Salva-se, sem depender de saldo, se acontecer <b>uma</b> destas combinações:</p>';
      if (sc && sc.cubes.length) {
        h += "<ol>" + sc.cubes.slice(0, 8).map(function (cb, k) { return '<li><span class="n">' + (k + 1) + '</span><span class="txt">' + cubeText(cb, c.vars, rivals) + '</span><span class="p" title="Probabilidade estimada desta combinação">' + pctTxt(cb.p / w) + "%</span></li>"; }).join("") + "</ol>";
        if (sc.cubes.length > 8 || sc.rest > 0) h += '<p class="more">E outras combinações menos prováveis' + (sc.rest > 0 ? " (" + pctTxt(sc.rest / w) + "% juntas)" : "") + ".</p>";
      } else if (c.complex) h += '<p class="empty">Combinações demais para listar uma a uma — veja a grade ao lado.</p>';
      else h += '<p class="empty">Nenhuma combinação garante. No máximo, fica no saldo de gols.</p>';
      if (dc && dc.cubes.length) {
        h += '<h3 class="panel-title" style="margin-top:24px">Fica no saldo de gols se…</h3><p class="panel-sub">Termina empatado em pontos e vitórias com um rival; decide o saldo de gols (e, se ainda empatar, gols pró e confronto direto). Saldo hoje: ' + saldoNow(id, a) + ".</p>";
        h += "<ol>" + dc.cubes.slice(0, 5).map(function (cb, k) { return '<li><span class="n">' + (k + 1) + '</span><span class="txt">' + cubeText(cb, c.vars, rivals) + '</span><span class="p">' + pctTxt(cb.p / w) + "%</span></li>"; }).join("") + "</ol>";
      }
      h += '<p class="more">Percentuais: chance estimada de cada combinação, dado este resultado ' + esc(deNm(id)) + ".</p></div>";
    }
    if (c.grid && c.vars && c.vars.length) {
      var vars = c.vars.map(function (mid) { var m = App.store.matches[mid]; return { abbrH: T(m.h).abbr, abbrA: T(m.a).abbr }; });
      h += '<div class="scen plate"><h3 class="panel-title">Todas as combinações</h3><p class="panel-sub">' + c.grid.length.toLocaleString("pt-BR") + " combinações dos " + plural(c.vars.length, "jogo que muda", "jogos que mudam") + " o desfecho. O quadrado contornado é o cenário mais provável.</p>";
      h += '<div class="scen-grid" data-combo="' + id + ":" + ci + '">' + C.scenarioGrid(c.grid, c.gridW, vars, { maxW: 560 }) + "</div>";
      h += '<div class="legend" style="color:var(--ink-2)"><span class="sw"><i style="background:var(--plate-3)"></i>Salvo</span><span class="sw"><i style="background:repeating-linear-gradient(45deg,#0A1F17 0 2px,#E7E7DD 2px 5px)"></i>Decide no saldo</span><span class="sw"><i style="background:var(--z4)"></i>Cai</span></div>';
      var ax = C.scenarioAxes(c.vars.length), gname = function (j) { var m = App.store.matches[c.vars[j]]; return esc(nm(m.h) + " × " + nm(m.a)); };
      h += '<p class="note" style="color:var(--ink-2);margin-top:12px"><b>Colunas</b>, do bloco maior ao menor: ' + ax.cols.map(gname).join(" › ") + "</p>";
      if (ax.rows.length) h += '<p class="note" style="color:var(--ink-2);margin-top:4px"><b>Linhas</b>, do bloco maior ao menor: ' + ax.rows.map(gname).join(" › ") + "</p>";
      h += '<p class="note" style="color:var(--ink-3);margin-top:4px">Em cada bloco: mandante vence, empate, visitante vence. Passe o dedo ou o mouse para ler um cenário.</p></div>';
    } else if (c.verdict === "mixed" || c.verdict === "saldo") {
      h += '<div class="scen plate"><h3 class="panel-title">Todas as combinações</h3><p class="panel-sub">São ' + (c.vars ? plural(c.vars.length, "jogo", "jogos") : "muitos jogos") + " mexendo no desfecho: a grade ficaria grande demais. As condições ao lado resumem todas elas.</p></div>";
    }
    return h + "</div>";
  }
  function saldoNow(id, a) {
    var ids = [id].concat(a.rivals.map(function (x) { return App.ids[x]; }));
    return ids.slice(0, 5).map(function (x) { var r = posOf(x, false); return esc(nm(x)) + " " + sgn(r.gd); }).join(", ");
  }
  function secadorBlock(id) {
    var L = App.live, i = idxOf(id), st = statusOf(i);
    if (!L || st !== "open") return "";
    var rows = [];
    L.matches.forEach(function (x) {
      var m = App.store.matches[x.id];
      if (m.h === id || m.a === id) return;
      var vals = x.cond.map(function (c) { return c[i]; });
      if (vals.some(function (v) { return v == null; })) return;
      var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
      if (mx - mn < 0.02) return; // só jogos que mudam a chance de verdade
      rows.push({ m: m, vals: vals, best: vals.indexOf(mn), spread: mx - mn });
    });
    rows.sort(function (a, b) { return b.spread - a.spread; });
    if (!rows.length) return "";
    var now = L.rel[i];
    var h = '<section class="section" aria-labelledby="t-sec"><div class="section-head"><h2 class="h2" id="t-sec">Secador oficial</h2><p>Para quem ' + esc(oNm(id)) + " deve torcer nos outros jogos, do que mais pesa ao que menos pesa. Hoje a chance de cair é " + pctTxt(now) + "%; o número mostra como ela fica com o resultado ideal.</p></div><div class=\"plate panel secador\">";
    rows.slice(0, 8).forEach(function (r) {
      var m = r.m, b = r.best;
      var txt = b === 0 ? "Torça " + peloNm(m.h) + " contra " + oNm(m.a) : b === 2 ? "Torça " + peloNm(m.a) + " contra " + oNm(m.h) : "Torça pelo empate em " + nm(m.h) + " × " + nm(m.a);
      h += '<div class="row"><div class="txt"><b>' + esc(txt) + "</b><span>" + esc(brDay(m.date) + " · " + brTime(m.date)) + " · chance de cair: " + esc(T(m.h).abbr) + " vence " + pctTxt(r.vals[0]) + "%, empate " + pctTxt(r.vals[1]) + "%, " + esc(T(m.a).abbr) + " vence " + pctTxt(r.vals[2]) + "%</span></div>" + meter(r.vals[b], false) + '<div class="gain">' + pctTxt(r.vals[b]) + "%</div></div>";
    });
    return h + "</div></section>";
  }
  function posBlock(id) {
    var L = App.live, i = idxOf(id);
    if (!L) return "";
    return '<section class="section" aria-labelledby="t-pos"><div class="section-head"><h2 class="h2" id="t-pos">Onde ' + esc(oNm(id)) + ' termina</h2><p>Chance de cada posição final. À direita da linha vermelha, o Z4.</p></div><div class="plate panel posdist">' + C.posDist(L.pos[i], App.ids.length - REL) + "</div></section>";
  }

  // ---------- tela: como calculamos ----------
  VIEWS.metodo = function () {
    var L = App.live, M = L ? L.model : null;
    var h = '<div class="prose"><h1 class="h1">Como calculamos</h1><p class="lede">Duas contas diferentes, cada uma com seu papel: a <em>certeza matemática</em>, que não depende de palpite nenhum, e a <em>chance estimada</em>, que depende de um modelo de força dos times.</p>';
    if (M) {
      h += '</div><div class="kv">' +
        '<div class="plate"><b class="num">' + M.matches + "</b><span>jogos da temporada usados no modelo</span></div>" +
        '<div class="plate"><b class="num">' + L.N.toLocaleString("pt-BR") + "</b><span>temporadas simuladas a cada cálculo</span></div>" +
        '<div class="plate"><b class="num">' + M.muH.toFixed(2).replace(".", ",") + "</b><span>gols esperados do mandante médio</span></div>" +
        '<div class="plate"><b class="num">' + M.muA.toFixed(2).replace(".", ",") + "</b><span>gols esperados do visitante médio</span></div>" +
        "</div><div class=\"prose\">";
    }
    h += '<h2 class="h2">1. Certeza matemática</h2>';
    h += "<p>Para cada clube, separamos os rivais que ainda podem terminar acima ou abaixo dele e listamos <strong>todas as combinações de vitória, empate e derrota</strong> dos jogos que envolvem esses clubes — milhões de cenários, contados um a um. Em cada cenário aplicamos o regulamento: pontos e depois número de vitórias. Se o clube termina fora do Z4 em todos, está <strong>salvo matematicamente</strong>; se termina dentro em todos, está <strong>rebaixado matematicamente</strong>.</p>";
    h += "<p>Quando o clube empata em pontos e vitórias com um rival na fronteira do Z4, o cenário fica marcado como <strong>“decide no saldo”</strong>: o saldo de gols depende de placares, não só de quem vence.</p>";
    h += "<p>As frases do tipo “basta o Grêmio não vencer” são uma simplificação exata dessa lista: agrupamos cenários em blocos (cada jogo com um, dois ou os três resultados possíveis) que cobrem todos os casos em que o clube escapa, sem incluir nenhum em que ele cai.</p>";
    h += '<h2 class="h2">2. Chance estimada</h2>';
    h += "<p>Cada time recebe uma força de ataque e de defesa ajustada por máxima verossimilhança nos resultados da temporada (modelo de Poisson, como em Maher, 1982), com vantagem de mando, mais peso para jogos recentes (o peso cai pela metade a cada 150 dias) e um leve puxão para a média, para não exagerar fases curtas. A correção de Dixon–Coles (1997) ajusta a frequência de placares baixos e empates" + (M ? " (ρ = " + M.rho.toFixed(2).replace(".", ",") + ")" : "") + ".</p>";
    h += "<p>Com essas forças, sorteamos o placar de cada jogo restante e montamos a tabela final " + (L ? L.N.toLocaleString("pt-BR") : "100.000") + " vezes. A chance de cair é a fração de simulações em que o clube termina entre os quatro últimos. Jogos em andamento partem do placar atual: só sorteamos os gols do tempo que falta.</p>";
    h += '<h2 class="h2">3. Desempate (REC 2026, art. 15)</h2><ol><li>Pontos</li><li>Número de vitórias</li><li>Saldo de gols</li><li>Gols pró</li><li>Confronto direto — só quando exatamente dois clubes seguem empatados</li><li>Menos cartões vermelhos, menos amarelos e sorteio — não temos esses dados; nas simulações viram sorteio</li></ol>';
    h += '<h2 class="h2">4. Limites honestos</h2><ul><li>O modelo não sabe de lesões, troca de técnico, motivação de quem não briga por nada ou time reserva.</li><li>Punições de pontos são lidas da classificação oficial quando ela difere da soma dos resultados.</li><li>“Decide no saldo” não é sorteio: um clube com saldo muito melhor quase sempre leva. A chance estimada já considera isso.</li></ul>';
    h += '<h2 class="h2">5. Dados e fontes</h2><p>Resultados, tabela e placares ao vivo vêm da API pública da ESPN, consultada pelo seu navegador a cada 20 segundos durante os jogos e a cada 5 minutos fora deles. Se a fonte cair, o site usa o último retrato salvo e avisa no topo.</p>';
    h += '<p>Para comparar com outros modelos: <a href="https://www.mat.ufmg.br/futebol/" rel="noopener">Probabilidades no Futebol (UFMG)</a> e <a href="https://valorfinal.com.br/brasileirao/chances-rebaixamento" rel="noopener">ValorFinal</a>.</p>';
    if (M) {
      var ranking = App.ids.map(function (id, i) { return { id: id, att: M.att[i], def: M.def[i] }; }).sort(function (a, b) { return (b.att / b.def) - (a.att / a.def); });
      h += '<h2 class="h2">6. Força dos times no modelo</h2><p>Ataque acima de 1 marca mais gols que a média; defesa abaixo de 1 sofre menos.</p></div>';
      h += '<div class="table-wrap"><table class="tbl" style="min-width:520px;max-width:720px"><thead><tr><th class="l" scope="col">#</th><th class="l" scope="col">Clube</th><th scope="col">Ataque</th><th scope="col">Defesa</th></tr></thead><tbody>';
      ranking.forEach(function (r, k) { h += '<tr><td class="pos">' + (k + 1) + '</td><td class="club l"><a href="#/time/' + r.id + '">' + crest(r.id, "crest-sm") + "<span>" + esc(nm(r.id)) + "</span></a></td><td>" + r.att.toFixed(2).replace(".", ",") + "</td><td>" + r.def.toFixed(2).replace(".", ",") + "</td></tr>"; });
      h += "</tbody></table></div>";
    } else h += "</div>";
    return h;
  };

  // ---------- interações ----------
  document.addEventListener("click", function (e) {
    var t = e.target.closest("button, [data-cell]");
    if (!t) return;
    if (t.hasAttribute("data-tmode")) { App.tableMode = t.getAttribute("data-tmode"); render(); }
    else if (t.hasAttribute("data-tview")) { App.tableView = t.getAttribute("data-tview"); render(); }
    else if (t.hasAttribute("data-tsort")) { App.tableSort = t.getAttribute("data-tsort"); render(); }
    else if (t.hasAttribute("data-cell")) {
      var parts = t.getAttribute("data-cell").split(":");
      App.teamCell[parts[0]] = +parts[1]; render();
      var cw = main.querySelector(".cond-wrap");
      if (cw && cw.getBoundingClientRect().top > window.innerHeight * 0.8) cw.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }
    else if (t.hasAttribute("data-pick")) {
      var pk = t.getAttribute("data-pick").split(":"), id = pk[0], o = +pk[1], cur = App.locks[id];
      var curO = cur ? (cur.hs != null ? E.outcomeOf(cur.hs, cur.as) : cur.o) : -1;
      if (curO === o) delete App.locks[id]; else App.locks[id] = { o: o };
      saveLocks(); render(true); computeSim();
    }
    else if (t.hasAttribute("data-half")) { App.simHalf = +t.getAttribute("data-half"); render(true); }
    else if (t.hasAttribute("data-sround")) { App.simRound = +t.getAttribute("data-sround"); render(true); }
    else if (t.getAttribute("data-act") === "score") { App.scoreOpen[t.getAttribute("data-id")] = true; render(true); var inp = main.querySelector('[data-score="' + t.getAttribute("data-id") + ':h"]'); if (inp) inp.focus(); }
    else if (t.getAttribute("data-act") === "clear") { App.locks = {}; App.scoreOpen = {}; saveLocks(); render(true); computeSim(); }
    else if (t.getAttribute("data-act") === "fill") {
      remaining().forEach(function (m) {
        if (App.locks[m.id]) return;
        var x = matchSummary(m.id); if (!x) return;
        var mp = x.modelP || x.p, best = mp.indexOf(Math.max.apply(null, mp));
        App.locks[m.id] = { o: best };
      });
      saveLocks(); render(true); computeSim();
    }
    else if (t.getAttribute("data-act") === "fix-live") {
      liveMatches().forEach(function (m) { App.locks[m.id] = { hs: m.hs, as: m.as }; });
      saveLocks(); render(true); computeSim();
    }
    else if (t.getAttribute("data-act") === "share") {
      var url = location.href.split("#")[0] + "#/simulador?p=" + encodeURIComponent(locksToParam());
      var done = function () { toast("", "Link copiado", "Quem abrir verá os seus palpites.", ""); };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { prompt("Copie o link:", url); });
      else prompt("Copie o link:", url);
    }
  });
  document.addEventListener("input", function (e) {
    var el = e.target;
    if (!el.hasAttribute || !el.hasAttribute("data-score")) return;
    el.value = el.value.replace(/\D/g, "").slice(0, 2);
    var id = el.getAttribute("data-score").split(":")[0];
    var hi = main.querySelector('[data-score="' + id + ':h"]'), ai = main.querySelector('[data-score="' + id + ':a"]');
    if (hi.value !== "" && ai.value !== "") App.locks[id] = { hs: +hi.value, as: +ai.value };
    else if (App.locks[id] && App.locks[id].hs != null) delete App.locks[id];
    saveLocks();
    main.querySelectorAll('[data-pick^="' + id + ':"]').forEach(function (b) {
      var o = +b.getAttribute("data-pick").split(":")[1], l = App.locks[id];
      b.setAttribute("aria-pressed", String(!!l && (l.hs != null ? E.outcomeOf(l.hs, l.as) : l.o) === o));
    });
    computeSim();
  });

  // dicas (tooltip) para marcas de gráficos e células de cenário
  var tip = document.getElementById("tip");
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.hidden = false;
    var w = tip.offsetWidth, hgt = tip.offsetHeight;
    var left = Math.min(window.innerWidth - w - 8, x + 14), top = y + 16;
    if (top + hgt > window.innerHeight - 8) top = y - hgt - 12;
    tip.style.left = Math.max(8, left) + "px"; tip.style.top = Math.max(8, top) + "px";
  }
  function tipFor(el) {
    if (el.hasAttribute("data-tip")) return esc(el.getAttribute("data-tip"));
    if (el.hasAttribute("data-i")) {
      var g = el.closest(".scen-grid"); if (!g) return null;
      var parts = g.getAttribute("data-combo").split(":"), a = App.analyses[parts[0]], c = a && a.combos[+parts[1]];
      if (!c) return null;
      var i = +el.getAttribute("data-i"), lines = [];
      c.vars.forEach(function (mid, q) {
        var m = App.store.matches[mid], d = Math.floor(i / Math.pow(3, q)) % 3;
        lines.push(esc(nm(m.h) + " × " + nm(m.a)) + ": <b>" + (d === 0 ? esc(nm(m.h)) + " vence" : d === 1 ? "empate" : esc(nm(m.a)) + " vence") + "</b>");
      });
      var st = ["Salvo", "Decide no saldo", "Cai"][c.grid[i]];
      return "<b>" + st + "</b> · " + pctTxt(c.gridW[i] / (c.weight || 1)) + "% de chance<br>" + lines.reverse().join("<br>");
    }
    return null;
  }
  document.addEventListener("mousemove", function (e) {
    var el = e.target.closest && e.target.closest("[data-tip], .scen-grid [data-i]");
    if (!el) { tip.hidden = true; return; }
    var html = tipFor(el);
    if (html) showTip(html, e.clientX, e.clientY); else tip.hidden = true;
  });
  document.addEventListener("touchstart", function (e) {
    var el = e.target.closest && e.target.closest("[data-tip], .scen-grid [data-i]");
    if (!el) { tip.hidden = true; return; }
    var html = tipFor(el), tch = e.touches[0];
    if (html) showTip(html, tch.clientX, tch.clientY);
  }, { passive: true });
  window.addEventListener("scroll", function () { tip.hidden = true; }, { passive: true });

  // ---------- partida ----------
  function boot() {
    if (!window.VC_SNAPSHOT) { main.innerHTML = '<div class="plate error-plate"><b>Dados não encontrados.</b><p>Rode <code>node tools/atualizar-dados.mjs</code> para gerar js/snapshot.js.</p></div>'; return; }
    setStore(VD.fromSnapshot(window.VC_SNAPSHOT));
    loadThermo();
    var r = currentRoute();
    if (r.name === "simulador") readLocksFromHash(r.q);
    saveLocks();
    render();
    computeLive();
    VD.refreshFull(App.store).then(function (changes) {
      App.source = "live"; App.lastUpdate = new Date(); App.netError = false;
      var real = changes.filter(function (c) { return !c.before || c.before.state !== c.after.state || c.before.hs !== c.after.hs || c.before.as !== c.after.as || c.before.minute !== c.after.minute || c.before.date !== c.after.date; });
      if (real.length) { derive(); render(); computeLive(); if (currentRoute().name === "simulador") computeSim(); }
      else { renderFacts(); renderStatus(); }
      return VD.fetchAdjustments(App.store, adjustmentBase());
    }).then(function (adj) {
      if (adj && Object.keys(adj).length) { App.adjustments = adj; derive(); render(); computeLive(); }
    }).catch(function (e) { console.warn("Fonte ao vivo indisponível:", e); App.netError = true; renderFacts(); })
      .then(schedulePoll);
  }
  // Modo de teste do ao vivo (console do navegador):
  //   VCDebug.live("401841334", 1, 0, 30)  → Corinthians 1×0 Grêmio aos 30'
  //   VCDebug.end("401841334")             → encerra o jogo com o placar atual
  // A próxima consulta à ESPN substitui o que for simulado para jogos do dia.
  window.VCDebug = {
    live: function (id, hs, as, minute) {
      var m = App.store.matches[id]; if (!m) return "jogo não encontrado";
      var before = Object.assign({}, m);
      m.state = "in"; m.hs = hs; m.as = as; m.minute = minute || 1; m.status = "STATUS_IN_PROGRESS";
      onChanges([{ before: before, after: Object.assign({}, m) }]);
      return nm(m.h) + " " + hs + "×" + as + " " + nm(m.a);
    },
    end: function (id) {
      var m = App.store.matches[id]; if (!m) return "jogo não encontrado";
      var before = Object.assign({}, m);
      m.state = "post"; m.hs = m.hs || 0; m.as = m.as || 0; m.minute = 0; m.status = "STATUS_FULL_TIME";
      onChanges([{ before: before, after: Object.assign({}, m) }]);
      return "encerrado";
    },
    app: App,
  };
  function adjustmentBase() {
    var S = E.prepare(Object.assign(buildInput(), { adjustments: {} })), out = {};
    S.ids.forEach(function (id, i) { out[id] = { pts: S.base.pts[i], pl: S.base.pl[i] }; });
    return out;
  }
  boot();
})();
