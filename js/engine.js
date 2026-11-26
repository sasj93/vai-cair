/* Vai Cair! — motor de cálculo.
 * Tudo aqui é puro (sem DOM): roda dentro de um Web Worker criado a partir do
 * texto desta função, no navegador sem worker, e no Node para testes.
 *
 * Regulamento modelado (REC Série A 2026, art. 15): 20 clubes, 4 rebaixados.
 * Desempate: pontos, vitórias, saldo, gols pró, confronto direto (só quando
 * exatamente 2 clubes seguem empatados), cartões e sorteio (não modelados:
 * tratados como indefinidos / sorteio).
 */
function VCEngineFactory() {
  "use strict";

  var MAXG = 10; // gols por time considerados na matriz de placares
  var SIDE = MAXG + 1;
  var CELLS = SIDE * SIDE;
  var SAFE = 0, SALDO = 1, REL = 2;

  // ---------- utilidades ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function poisPmf(lambda, n) {
    var out = new Float64Array(n + 1), p = Math.exp(-lambda);
    out[0] = p;
    for (var k = 1; k <= n; k++) { p *= lambda / k; out[k] = p; }
    return out;
  }
  function dcTau(i, j, lh, la, rho) {
    if (i === 0 && j === 0) return 1 - lh * la * rho;
    if (i === 0 && j === 1) return 1 + lh * rho;
    if (i === 1 && j === 0) return 1 + la * rho;
    if (i === 1 && j === 1) return 1 - rho;
    return 1;
  }
  function outcomeOf(hs, as) { return hs > as ? 0 : hs === as ? 1 : 2; }

  // ---------- modelo de força (Poisson multiplicativo + Dixon–Coles) ----------
  // λ_mandante = muH · ataque_m · defesa_v ; λ_visitante = muA · ataque_v · defesa_m
  // Ajuste por máxima verossimilhança (iterações de ponto fixo), com peso que
  // decai pela metade a cada `halfLifeDays` e um prior que puxa cada força para 1.
  function fitModel(n, played, opts) {
    opts = opts || {};
    var halfLife = opts.halfLifeDays || 150;
    var prior = opts.prior == null ? 4 : opts.prior;
    var tRef = opts.tRef || 0, k, i, m;
    for (k = 0; k < played.length; k++) if (played[k].t > tRef) tRef = played[k].t;
    var w = new Float64Array(played.length);
    for (k = 0; k < played.length; k++) w[k] = Math.pow(0.5, (tRef - played[k].t) / 864e5 / halfLife);
    var att = new Float64Array(n).fill(1), def = new Float64Array(n).fill(1);
    var muH = 1.4, muA = 1.1;
    var an = new Float64Array(n), ad = new Float64Array(n), dn = new Float64Array(n), dd = new Float64Array(n);
    for (var it = 0; it < 80; it++) {
      var nh = 0, dh = 0, na = 0, da = 0;
      for (k = 0; k < played.length; k++) {
        m = played[k];
        nh += w[k] * m.hs; dh += w[k] * att[m.hi] * def[m.ai];
        na += w[k] * m.as; da += w[k] * att[m.ai] * def[m.hi];
      }
      muH = nh / dh; muA = na / da;
      an.fill(0); ad.fill(0); dn.fill(0); dd.fill(0);
      for (k = 0; k < played.length; k++) {
        m = played[k]; var wk = w[k];
        an[m.hi] += wk * m.hs; ad[m.hi] += wk * muH * def[m.ai];
        an[m.ai] += wk * m.as; ad[m.ai] += wk * muA * def[m.hi];
        dn[m.ai] += wk * m.hs; dd[m.ai] += wk * muH * att[m.hi];
        dn[m.hi] += wk * m.as; dd[m.hi] += wk * muA * att[m.ai];
      }
      var sa = 0, sd = 0;
      for (i = 0; i < n; i++) {
        att[i] = (an[i] + prior) / (ad[i] + prior);
        def[i] = (dn[i] + prior) / (dd[i] + prior);
        sa += Math.log(att[i]); sd += Math.log(def[i]);
      }
      var ga = Math.exp(sa / n), gd = Math.exp(sd / n);
      for (i = 0; i < n; i++) { att[i] /= ga; def[i] /= gd; }
    }
    // ρ de Dixon–Coles: busca em grade maximizando a verossimilhança ponderada.
    var bestRho = 0, bestLL = -Infinity;
    for (var r = -0.3; r <= 0.2001; r += 0.01) {
      var ll = 0, okRho = true;
      for (k = 0; k < played.length; k++) {
        m = played[k];
        if (m.hs > 1 || m.as > 1) continue;
        var lh = muH * att[m.hi] * def[m.ai], la = muA * att[m.ai] * def[m.hi];
        var tau = dcTau(m.hs, m.as, lh, la, r);
        if (tau <= 0) { okRho = false; break; }
        ll += w[k] * Math.log(tau);
      }
      if (okRho && ll > bestLL) { bestLL = ll; bestRho = Math.round(r * 100) / 100; }
    }
    return { n: n, att: att, def: def, muH: muH, muA: muA, rho: bestRho, matches: played.length };
  }

  function expectedGoals(model, hi, ai) {
    return [model.muH * model.att[hi] * model.def[ai], model.muA * model.att[ai] * model.def[hi]];
  }

  // Distribuição do placar final de um jogo que ainda não começou.
  function preMatrix(lh, la, rho) {
    var ph = poisPmf(lh, MAXG), pa = poisPmf(la, MAXG), cells = new Float64Array(CELLS), s = 0;
    for (var i = 0; i <= MAXG; i++) for (var j = 0; j <= MAXG; j++) {
      var v = ph[i] * pa[j] * dcTau(i, j, lh, la, rho);
      if (v < 0) v = 0;
      cells[i * SIDE + j] = v; s += v;
    }
    for (var c = 0; c < CELLS; c++) cells[c] /= s;
    return cells;
  }
  // Jogo em andamento: gols que faltam ~ Poisson(λ · fração de tempo restante).
  function remainingFraction(minute) {
    var m = Math.max(0, Math.min(minute || 0, 96));
    return Math.max(0.01, (97 - m) / 97);
  }

  // ---------- preparação do estado ----------
  // input: { teamIds, matches:[{id,h,a,hs,as,state,minute,date}], adjustments:{id:pts},
  //          locks:{matchId:{o}|{hs,as}}, cutoff (opcional: considera só os N primeiros jogos encerrados) }
  function prepare(input) {
    var ids = input.teamIds, n = ids.length, idx = {}, i;
    for (i = 0; i < n; i++) idx[ids[i]] = i;
    var relSpots = input.relSpots || 4;
    var pts = new Int32Array(n), w = new Int32Array(n), d = new Int32Array(n), l = new Int32Array(n);
    var gf = new Int32Array(n), ga = new Int32Array(n), pl = new Int32Array(n);
    var h2hPts = new Int32Array(n * n), h2hGd = new Int32Array(n * n);
    var played = [], rem = [];
    var locks = input.locks || {};
    var ms = input.matches.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var postSeen = 0, cutoff = input.cutoff == null ? Infinity : input.cutoff;

    function applyResult(hi, ai, hs, as) {
      pl[hi]++; pl[ai]++; gf[hi] += hs; ga[hi] += as; gf[ai] += as; ga[ai] += hs;
      h2hGd[hi * n + ai] += hs - as; h2hGd[ai * n + hi] += as - hs;
      if (hs > as) { pts[hi] += 3; w[hi]++; l[ai]++; h2hPts[hi * n + ai] += 3; }
      else if (hs === as) { pts[hi]++; pts[ai]++; d[hi]++; d[ai]++; h2hPts[hi * n + ai]++; h2hPts[ai * n + hi]++; }
      else { pts[ai] += 3; w[ai]++; l[hi]++; h2hPts[ai * n + hi] += 3; }
    }

    var lastT = 0;
    for (var k = 0; k < ms.length; k++) {
      var m = ms[k];
      if (!(m.h in idx) || !(m.a in idx)) continue;
      var hi = idx[m.h], ai = idx[m.a];
      var isPost = m.state === "post" && m.hs != null && postSeen < cutoff;
      if (isPost) {
        postSeen++;
        applyResult(hi, ai, m.hs, m.as);
        var t = Date.parse(m.date);
        if (t > lastT) lastT = t;
        played.push({ hi: hi, ai: ai, hs: m.hs, as: m.as, t: t });
      } else if (m.state === "post" && m.hs != null) {
        rem.push({ m: m, hi: hi, ai: ai, live: false }); // depois do corte (histórico)
      } else {
        rem.push({ m: m, hi: hi, ai: ai, live: m.state === "in" && m.hs != null });
      }
    }
    var adj = input.adjustments || {};
    for (var id in adj) if (id in idx && input.cutoff == null) pts[idx[id]] += adj[id];

    var model = fitModel(n, played, { tRef: lastT });

    // jogos restantes: matrizes, probabilidades e travas do simulador
    var R = [];
    for (k = 0; k < rem.length; k++) {
      var r = rem[k], mm = r.m, xg = expectedGoals(model, r.hi, r.ai);
      var cells, offH = 0, offA = 0, dist;
      if (r.live) {
        var f = remainingFraction(mm.minute);
        var ph = poisPmf(xg[0] * f, MAXG), pa = poisPmf(xg[1] * f, MAXG);
        cells = new Float64Array(CELLS);
        for (var a1 = 0; a1 <= MAXG; a1++) for (var b1 = 0; b1 <= MAXG; b1++) cells[a1 * SIDE + b1] = ph[a1] * pa[b1];
        offH = mm.hs; offA = mm.as;
      } else {
        cells = preMatrix(xg[0], xg[1], model.rho);
      }
      // probabilidades de V/E/D (placar final = offset + células)
      var pO = [0, 0, 0];
      for (var c = 0; c < CELLS; c++) {
        var fh = offH + ((c / SIDE) | 0), fa = offA + (c % SIDE);
        pO[outcomeOf(fh, fa)] += cells[c];
      }
      var lock = locks[mm.id] || null, fixedO = -1, fixedScore = null;
      if (lock && lock.hs != null && lock.as != null) { fixedScore = [lock.hs | 0, lock.as | 0]; fixedO = outcomeOf(fixedScore[0], fixedScore[1]); }
      else if (lock && lock.o != null) fixedO = lock.o;
      // CDFs: geral e condicionadas ao resultado (para travas de V/E/D)
      var cdfs = [null, null, null, null];
      for (var oc = -1; oc < 3; oc++) {
        var cdf = new Float64Array(CELLS), acc = 0;
        for (c = 0; c < CELLS; c++) {
          var fh2 = offH + ((c / SIDE) | 0), fa2 = offA + (c % SIDE);
          if (oc === -1 || outcomeOf(fh2, fa2) === oc) acc += cells[c];
          cdf[c] = acc;
        }
        if (acc > 0) for (c = 0; c < CELLS; c++) cdf[c] /= acc;
        cdfs[oc + 1] = acc > 0 ? cdf : null;
      }
      var probs = pO.slice();
      if (fixedO >= 0) probs = [fixedO === 0 ? 1 : 0, fixedO === 1 ? 1 : 0, fixedO === 2 ? 1 : 0];
      R.push({
        id: mm.id, hi: r.hi, ai: r.ai, live: r.live, date: mm.date, minute: mm.minute || 0,
        curH: r.live ? mm.hs : null, curA: r.live ? mm.as : null,
        xgH: xg[0], xgA: xg[1], offH: offH, offA: offA,
        cdf: fixedO >= 0 && !fixedScore ? cdfs[fixedO + 1] || cdfs[0] : cdfs[0],
        modelP: pO, p: probs, fixedO: fixedO, fixedScore: fixedScore,
      });
    }
    // jogos entre o mesmo par (para confronto direto simulado)
    var pairRem = {};
    for (k = 0; k < R.length; k++) {
      var key1 = R[k].hi * n + R[k].ai, key2 = R[k].ai * n + R[k].hi;
      (pairRem[key1] = pairRem[key1] || []).push(k);
      (pairRem[key2] = pairRem[key2] || []).push(k);
    }
    return {
      n: n, ids: ids, idx: idx, relSpots: relSpots,
      base: { pts: pts, w: w, d: d, l: l, gf: gf, ga: ga, pl: pl },
      h2hPts: h2hPts, h2hGd: h2hGd, pairRem: pairRem,
      rem: R, model: model, playedCount: played.length,
    };
  }

  // ---------- classificação com critérios de desempate ----------
  // Retorna a ordem (índices dos clubes, do 1º ao último).
  function rankOrder(S, pts, w, gf, ga, simH, simA, rand, order, keys) {
    var n = S.n, i, j;
    for (i = 0; i < n; i++) {
      order[i] = i;
      keys[i] = ((pts[i] * 64 + w[i]) * 4096 + (gf[i] - ga[i] + 2048)) * 512 + gf[i];
    }
    for (i = 1; i < n; i++) { // insertion sort, desc
      var v = order[i], kv = keys[v];
      j = i - 1;
      while (j >= 0 && keys[order[j]] < kv) { order[j + 1] = order[j]; j--; }
      order[j + 1] = v;
    }
    // empates exatos em todos os critérios numéricos
    i = 0;
    while (i < n) {
      j = i + 1;
      while (j < n && keys[order[j]] === keys[order[i]]) j++;
      var size = j - i;
      if (size === 2) {
        var a = order[i], b = order[i + 1], r = h2hCompare(S, a, b, simH, simA);
        if (r === 0) r = rand() < 0.5 ? 1 : -1; // cartões / sorteio
        if (r < 0) { order[i] = b; order[i + 1] = a; }
      } else if (size > 2) {
        for (var x = j - 1; x > i; x--) { // embaralha: critérios não modelados
          var y = i + Math.floor(rand() * (x - i + 1)), tmp = order[x]; order[x] = order[y]; order[y] = tmp;
        }
      }
      i = j;
    }
    return order;
  }
  // >0 se a fica à frente de b no confronto direto (pontos, depois saldo).
  function h2hCompare(S, a, b, simH, simA) {
    var n = S.n, pa = S.h2hPts[a * n + b], pb = S.h2hPts[b * n + a], gdab = S.h2hGd[a * n + b];
    var list = S.pairRem[a * n + b] || [];
    for (var k = 0; k < list.length; k++) {
      var R = S.rem[list[k]], hs = simH[list[k]], as = simA[list[k]];
      var aHome = R.hi === a, ga = aHome ? hs : as, gb = aHome ? as : hs;
      gdab += ga - gb;
      if (ga > gb) pa += 3; else if (ga === gb) { pa++; pb++; } else pb += 3;
    }
    if (pa !== pb) return pa - pb;
    return gdab;
  }

  // ---------- Monte Carlo ----------
  function createSim(S, seed) {
    var n = S.n, R = S.rem, nr = R.length;
    var rand = mulberry32(seed || 20261126);
    var st = {
      N: 0,
      posCount: new Float64Array(n * n),
      relCount: new Float64Array(n),
      ptsSum: new Float64Array(n),
      oCount: new Float64Array(nr * 3),
      condRel: new Float64Array(nr * 3 * n),
      own: [], z4: {},
    };
    // índices dos jogos de cada clube (para estatística condicional aos próprios resultados)
    var ownIdx = [];
    for (var t = 0; t < n; t++) {
      var lst = [];
      for (var k = 0; k < nr; k++) if ((R[k].hi === t || R[k].ai === t) && R[k].fixedO < 0) lst.push(k);
      if (lst.length > 4) lst = lst.slice(0, 4);
      ownIdx.push(lst);
      var size = Math.pow(3, lst.length);
      st.own.push({ games: lst, count: new Float64Array(size), rel: new Float64Array(size) });
    }
    var pts = new Int32Array(n), w = new Int32Array(n), gf = new Int32Array(n), ga = new Int32Array(n);
    var simH = new Int16Array(nr), simA = new Int16Array(nr), simO = new Int8Array(nr);
    var order = new Int32Array(n), keys = new Float64Array(n), isRel = new Uint8Array(n);
    var relFrom = n - S.relSpots;

    function run(count) {
      for (var s = 0; s < count; s++) {
        pts.set(S.base.pts); w.set(S.base.w); gf.set(S.base.gf); ga.set(S.base.ga);
        for (var k = 0; k < nr; k++) {
          var M = R[k], hs, as;
          if (M.fixedScore) { hs = M.fixedScore[0]; as = M.fixedScore[1]; }
          else {
            var u = rand(), cdf = M.cdf, lo = 0, hi = CELLS - 1;
            while (lo < hi) { var mid = (lo + hi) >> 1; if (cdf[mid] < u) lo = mid + 1; else hi = mid; }
            hs = M.offH + ((lo / SIDE) | 0); as = M.offA + (lo % SIDE);
          }
          simH[k] = hs; simA[k] = as;
          var hI = M.hi, aI = M.ai;
          gf[hI] += hs; ga[hI] += as; gf[aI] += as; ga[aI] += hs;
          if (hs > as) { pts[hI] += 3; w[hI]++; simO[k] = 0; }
          else if (hs === as) { pts[hI]++; pts[aI]++; simO[k] = 1; }
          else { pts[aI] += 3; w[aI]++; simO[k] = 2; }
        }
        rankOrder(S, pts, w, gf, ga, simH, simA, rand, order, keys);
        isRel.fill(0);
        var z4key = "";
        for (var p = 0; p < n; p++) {
          var t2 = order[p];
          st.posCount[t2 * n + p]++;
          st.ptsSum[t2] += pts[t2];
          if (p >= relFrom) { isRel[t2] = 1; st.relCount[t2]++; }
        }
        // conjunto do Z4 (ordenado por índice, para contar cenários)
        var rl = [];
        for (var q = relFrom; q < n; q++) rl.push(order[q]);
        rl.sort(function (x, y) { return x - y; });
        z4key = rl.join(",");
        st.z4[z4key] = (st.z4[z4key] || 0) + 1;
        for (k = 0; k < nr; k++) {
          var base = (k * 3 + simO[k]);
          st.oCount[base]++;
          var off = base * n;
          for (q = relFrom; q < n; q++) st.condRel[off + order[q]]++;
        }
        for (var t3 = 0; t3 < n; t3++) {
          var g = ownIdx[t3]; if (!g.length) continue;
          var code = 0;
          for (var j = g.length - 1; j >= 0; j--) code = code * 3 + ownOutcome(R[g[j]], t3, simO[g[j]]);
          st.own[t3].count[code]++;
          if (isRel[t3]) st.own[t3].rel[code]++;
        }
        st.N++;
      }
    }
    return { run: run, state: st };
  }
  // resultado do ponto de vista do clube t: 0 vitória, 1 empate, 2 derrota
  function ownOutcome(M, t, o) {
    if (o === 1) return 1;
    var homeWon = o === 0;
    return (M.hi === t) === homeWon ? 0 : 2;
  }

  function summarize(S, st) {
    var n = S.n, N = st.N || 1, R = S.rem, nr = R.length, t, k, o;
    var rel = [], pos = [], expPts = [];
    for (t = 0; t < n; t++) {
      rel.push(st.relCount[t] / N);
      expPts.push(st.ptsSum[t] / N);
      var row = [];
      for (var p = 0; p < n; p++) row.push(st.posCount[t * n + p] / N);
      pos.push(row);
    }
    var matches = [];
    for (k = 0; k < nr; k++) {
      var cond = [];
      for (o = 0; o < 3; o++) {
        var c = st.oCount[k * 3 + o], arr = [];
        for (t = 0; t < n; t++) arr.push(c > 0 ? st.condRel[(k * 3 + o) * n + t] / c : null);
        cond.push(arr);
      }
      // peso do jogo: variação esperada nas chances de queda de todos os clubes
      var lev = 0;
      for (t = 0; t < n; t++) for (o = 0; o < 3; o++) {
        var po = st.oCount[k * 3 + o] / N;
        if (po > 0 && cond[o][t] != null) lev += po * Math.abs(cond[o][t] - rel[t]);
      }
      matches.push({ id: R[k].id, p: R[k].p, modelP: R[k].modelP, cond: cond, leverage: lev });
    }
    var own = st.own.map(function (ow) {
      var out = [];
      for (var c2 = 0; c2 < ow.count.length; c2++) out.push(ow.count[c2] > 0 ? { n: ow.count[c2], rel: ow.rel[c2] / ow.count[c2] } : { n: 0, rel: null });
      return { games: ow.games.map(function (g) { return R[g].id; }), combos: out };
    });
    var z4 = Object.keys(st.z4).map(function (key) {
      return { teams: key.split(",").map(Number), p: st.z4[key] / N };
    }).sort(function (a, b) { return b.p - a.p; }).slice(0, 8);
    return { N: st.N, rel: rel, pos: pos, expPts: expPts, matches: matches, own: own, z4: z4 };
  }

  // ---------- status matemático rápido (limites de pontos) ----------
  function bounds(S) {
    var n = S.n, R = S.rem, minP = [], maxP = [], minW = [], maxW = [], left = [];
    for (var t = 0; t < n; t++) { minP.push(S.base.pts[t]); maxP.push(S.base.pts[t]); minW.push(S.base.w[t]); maxW.push(S.base.w[t]); left.push(0); }
    for (var k = 0; k < R.length; k++) {
      var M = R[k];
      if (M.fixedO >= 0) {
        if (M.fixedO === 0) { minP[M.hi] += 3; maxP[M.hi] += 3; minW[M.hi]++; maxW[M.hi]++; }
        else if (M.fixedO === 1) { minP[M.hi]++; maxP[M.hi]++; minP[M.ai]++; maxP[M.ai]++; }
        else { minP[M.ai] += 3; maxP[M.ai] += 3; minW[M.ai]++; maxW[M.ai]++; }
      } else {
        maxP[M.hi] += 3; maxP[M.ai] += 3; maxW[M.hi]++; maxW[M.ai]++; left[M.hi]++; left[M.ai]++;
      }
    }
    return { minP: minP, maxP: maxP, minW: minW, maxW: maxW, left: left };
  }
  function surelyAbove(B, x, t) {
    return B.minP[x] > B.maxP[t] || (B.minP[x] === B.maxP[t] && B.minW[x] > B.maxW[t]);
  }

  // ---------- análise exata: "o que o clube precisa para não cair" ----------
  var MAX_VARS = 15;
  function analyzeTeam(S, t, opts) {
    opts = opts || {};
    var n = S.n, R = S.rem, B = bounds(S), safeMaxPos = n - S.relSpots; // posição ≤ 16 = salvo
    var fixedAbove = 0, fixedBelow = 0, U = [], x, k;
    for (x = 0; x < n; x++) {
      if (x === t) continue;
      if (surelyAbove(B, x, t)) fixedAbove++;
      else if (surelyAbove(B, t, x)) fixedBelow++;
      else U.push(x);
    }
    var res = { team: t, fixedAbove: fixedAbove, fixedBelow: fixedBelow, rivals: U.slice() };
    if (fixedAbove >= safeMaxPos) { res.status = "rel"; res.reason = "acima"; return res; }
    if (fixedAbove + U.length + 1 <= safeMaxPos) { res.status = "safe"; res.reason = "abaixo"; return res; }

    var inU = new Uint8Array(n); inU[t] = 1; for (k = 0; k < U.length; k++) inU[U[k]] = 1;
    var own = [], others = [];
    var basePts = new Int32Array(S.base.pts), baseW = new Int32Array(S.base.w);
    for (k = 0; k < R.length; k++) {
      var M = R[k];
      if (M.fixedO >= 0) { applyO(basePts, baseW, M, M.fixedO, 1); continue; }
      if (M.hi === t || M.ai === t) own.push(k);
      else if (inU[M.hi] || inU[M.ai]) others.push(k);
    }
    res.ownMatches = own.map(function (k2) { return R[k2].id; });
    if (own.length + others.length > MAX_VARS) {
      res.status = "open"; res.tooMany = true; res.vars = own.length + others.length; return res;
    }
    var nO = others.length, size = Math.pow(3, nO), nOwn = Math.pow(3, own.length);
    var pts = new Int32Array(n), w = new Int32Array(n);
    var Uo = U, nU = U.length;
    var combos = [], tot = { safe: 0, saldo: 0, rel: 0 }, cnt = { safe: 0, saldo: 0, rel: 0 };
    var dig = new Int8Array(nO), prod = new Float64Array(nO + 1);
    for (var oc = 0; oc < nOwn; oc++) {
      pts.set(basePts); w.set(baseW);
      var ownOut = [], ownW = 1, code = oc, ownPts = 0;
      for (k = 0; k < own.length; k++) {
        var tO = code % 3; code = (code - tO) / 3; // resultado do ponto de vista do clube
        var Mo = R[own[k]], o = tO === 1 ? 1 : ((Mo.hi === t) === (tO === 0) ? 0 : 2);
        applyO(pts, w, Mo, o, 1); ownOut.push(tO); ownW *= Mo.p[o];
        ownPts += tO === 0 ? 3 : tO === 1 ? 1 : 0;
      }
      // odômetro sobre os outros jogos, começando com todos em "vitória do mandante"
      for (k = 0; k < nO; k++) { dig[k] = 0; applyO(pts, w, R[others[k]], 0, 1); }
      prod[nO] = ownW;
      for (k = nO - 1; k >= 0; k--) prod[k] = prod[k + 1] * R[others[k]].p[0];
      var status = new Uint8Array(size), weight = new Float32Array(size);
      var sw = [0, 0, 0], sc = [0, 0, 0];
      for (var c = 0; c < size; c++) {
        var Tp = pts[t], Tw = w[t], above = 0, tied = 0;
        for (var u = 0; u < nU; u++) {
          var xu = Uo[u], pu = pts[xu];
          if (pu > Tp || (pu === Tp && w[xu] > Tw)) above++;
          else if (pu === Tp && w[xu] === Tw) tied++;
        }
        var best = fixedAbove + above + 1, worst = best + tied;
        var s = worst <= safeMaxPos ? SAFE : best > safeMaxPos ? REL : SALDO;
        status[c] = s; weight[c] = prod[0]; sw[s] += prod[0]; sc[s]++;
        // incrementa
        var j = 0;
        while (j < nO) {
          var Mj = R[others[j]], old = dig[j];
          applyO(pts, w, Mj, old, -1);
          if (old < 2) { dig[j] = old + 1; applyO(pts, w, Mj, old + 1, 1); break; }
          dig[j] = 0; applyO(pts, w, Mj, 0, 1); j++;
        }
        if (j >= nO) j = nO - 1;
        for (var q = j; q >= 0; q--) prod[q] = prod[q + 1] * R[others[q]].p[dig[q]];
      }
      var pSum = sw[0] + sw[1] + sw[2];
      var combo = {
        own: ownOut, pts: ownPts, weight: ownW,
        pSafe: pSum > 0 ? sw[0] / pSum : 0, pSaldo: pSum > 0 ? sw[1] / pSum : 0, pRel: pSum > 0 ? sw[2] / pSum : 0,
        nSafe: sc[0], nSaldo: sc[1], nRel: sc[2], total: size,
      };
      combo.verdict = sc[0] === size ? "safe" : sc[2] === size ? "rel" : sc[1] === size ? "saldo" : "mixed";
      if (combo.verdict !== "safe" && combo.verdict !== "rel" && !opts.noExplain) explain(S, others, status, weight, combo, opts);
      combos.push(combo);
      tot.safe += sw[0]; tot.saldo += sw[1]; tot.rel += sw[2];
      cnt.safe += sc[0]; cnt.saldo += sc[1]; cnt.rel += sc[2];
    }
    res.combos = combos; res.weights = tot; res.counts = cnt; res.totalScenarios = size * nOwn;
    res.otherMatches = others.map(function (k2) { return R[k2].id; });
    res.status = cnt.saldo === 0 && cnt.rel === 0 ? "safe" : cnt.saldo === 0 && cnt.safe === 0 ? "rel" : "open";
    return res;
  }
  function applyO(pts, w, M, o, sign) {
    if (o === 0) { pts[M.hi] += 3 * sign; w[M.hi] += sign; }
    else if (o === 1) { pts[M.hi] += sign; pts[M.ai] += sign; }
    else { pts[M.ai] += 3 * sign; w[M.ai] += sign; }
  }

  // Reduz para os jogos que de fato mudam o desfecho e escreve condições mínimas.
  function explain(S, others, status, weight, combo, opts) {
    var nO = others.length, size = status.length, pow = [], j, c;
    for (j = 0; j <= nO; j++) pow.push(Math.pow(3, j));
    var relevant = [];
    for (j = 0; j < nO; j++) {
      var matters = false;
      for (c = 0; c < size && !matters; c++) {
        if (((c / pow[j]) | 0) % 3 !== 0) continue;
        var s0 = status[c];
        if (status[c + pow[j]] !== s0 || status[c + 2 * pow[j]] !== s0) matters = true;
      }
      if (matters) relevant.push(j);
    }
    var nr = relevant.length, rsize = Math.pow(3, nr);
    var rStatus = new Uint8Array(rsize), rWeight = new Float64Array(rsize);
    for (c = 0; c < size; c++) {
      var ri = 0;
      for (var q = nr - 1; q >= 0; q--) ri = ri * 3 + (((c / pow[relevant[q]]) | 0) % 3);
      rWeight[ri] += weight[c];
      rStatus[ri] = status[c];
    }
    combo.vars = relevant.map(function (jj) { return S.rem[others[jj]].id; });
    var maxGrid = opts.maxGridVars == null ? 8 : opts.maxGridVars;
    if (nr <= maxGrid) { combo.grid = Array.from(rStatus); combo.gridW = Array.from(rWeight, function (v) { return Math.round(v * 1e6) / 1e6; }); }
    if (nr <= 11) {
      combo.safeCubes = cover(rStatus, rWeight, nr, function (s) { return s === SAFE ? 1 : -1; }, 40);
      combo.saldoCubes = cover(rStatus, rWeight, nr, function (s) { return s === SALDO ? 1 : -1; }, 30);
    } else combo.complex = true;
  }

  // Cobertura gulosa por "cubos" (cada jogo: subconjunto de {mandante, empate, visitante}).
  function cover(st, wt, nv, cls, maxCubes) {
    var size = st.length, pow = [], j, c;
    for (j = 0; j <= nv; j++) pow.push(Math.pow(3, j));
    var C = new Int8Array(size), targets = [];
    for (c = 0; c < size; c++) { C[c] = cls(st[c]); if (C[c] === 1) targets.push(c); }
    if (!targets.length) return { cubes: [], rest: 0, total: 0 };
    targets.sort(function (a, b) { return wt[b] - wt[a]; });
    // importância de cada jogo: quanto peso troca de classe ao mudar só ele
    var imp = new Float64Array(nv);
    for (j = 0; j < nv; j++) for (c = 0; c < size; c++) {
      var dj = ((c / pow[j]) | 0) % 3;
      if (dj === 2) continue;
      var c2 = c + pow[j];
      if ((C[c] === 1 && C[c2] === -1) || (C[c] === -1 && C[c2] === 1)) imp[j] += wt[c] + wt[c2];
    }
    var orderV = []; for (j = 0; j < nv; j++) orderV.push(j);
    orderV.sort(function (a, b) { return imp[a] - imp[b]; });
    var covered = new Uint8Array(size), cubes = [];
    function each(masks, fn) { // percorre os pontos do cubo; fn retorna false para parar
      var digs = [], cur = new Int8Array(nv), ii;
      for (ii = 0; ii < nv; ii++) { var opt = []; for (var v = 0; v < 3; v++) if (masks[ii] & (1 << v)) opt.push(v); digs.push(opt); }
      var pos = new Int8Array(nv);
      while (true) {
        var idx = 0;
        for (ii = nv - 1; ii >= 0; ii--) idx = idx * 3 + digs[ii][pos[ii]];
        if (fn(idx) === false) return false;
        ii = 0;
        while (ii < nv) { pos[ii]++; if (pos[ii] < digs[ii].length) break; pos[ii] = 0; ii++; }
        if (ii >= nv) return true;
      }
    }
    function ok(masks) { return each(masks, function (i) { return C[i] !== -1; }); }
    function gain(masks) { var g = 0; each(masks, function (i) { if (C[i] === 1 && !covered[i]) g += wt[i] + 1e-12; }); return g; }
    var totalW = 0; for (c = 0; c < targets.length; c++) totalW += wt[targets[c]];
    for (var ti = 0; ti < targets.length; ti++) {
      var p0 = targets[ti];
      if (covered[p0]) continue;
      if (cubes.length >= maxCubes) break;
      var masks = new Int8Array(nv);
      for (j = 0; j < nv; j++) masks[j] = 1 << (((p0 / pow[j]) | 0) % 3);
      for (var oi = 0; oi < nv; oi++) {
        j = orderV[oi]; var keep = masks[j]; masks[j] = 7;
        if (!ok(masks)) masks[j] = keep;
      }
      for (oi = 0; oi < nv; oi++) {
        j = orderV[oi]; if (masks[j] === 7) continue;
        var single = masks[j], bestM = single, bestG = -1;
        for (var v2 = 0; v2 < 3; v2++) {
          if (single & (1 << v2)) continue;
          masks[j] = single | (1 << v2);
          if (ok(masks)) { var g = gain(masks); if (g > bestG) { bestG = g; bestM = masks[j]; } }
        }
        masks[j] = bestM;
      }
      var cubeW = 0;
      each(masks, function (i) { if (C[i] === 1) { if (!covered[i]) cubeW += wt[i]; covered[i]++; } });
      cubes.push({ masks: Array.from(masks), w: cubeW });
    }
    // remove cubos redundantes (do menos provável para o mais provável)
    for (var ci = cubes.length - 1; ci >= 0; ci--) {
      var redundant = each(cubes[ci].masks, function (i) { return C[i] !== 1 || covered[i] >= 2; });
      if (redundant) { each(cubes[ci].masks, function (i) { if (C[i] === 1) covered[i]--; }); cubes.splice(ci, 1); }
    }
    // peso total de cada cubo (pontos-alvo dentro dele)
    cubes.forEach(function (cb) { var s = 0; each(cb.masks, function (i) { if (C[i] === 1) s += wt[i]; }); cb.p = s; });
    cubes.sort(function (a, b) { return b.p - a.p; });
    var uncovered = 0; for (c = 0; c < targets.length; c++) if (!covered[targets[c]]) uncovered += wt[targets[c]];
    return { cubes: cubes.map(function (cb) { return { masks: cb.masks, p: cb.p }; }), rest: uncovered, total: totalW };
  }

  // ---------- status de todos os clubes ----------
  function mathStatus(S, onlyTeams) {
    var out = [];
    for (var t = 0; t < S.n; t++) {
      if (onlyTeams && onlyTeams.indexOf(t) < 0) { out.push(null); continue; }
      var a = analyzeTeam(S, t, { maxGridVars: -1, noExplain: true });
      out.push({ status: a.status, tooMany: !!a.tooMany });
    }
    return out;
  }

  return {
    SAFE: SAFE, SALDO: SALDO, REL: REL,
    fitModel: fitModel, prepare: prepare, createSim: createSim, summarize: summarize,
    analyzeTeam: analyzeTeam, bounds: bounds, mathStatus: mathStatus, rankOrder: rankOrder,
    mulberry32: mulberry32, outcomeOf: outcomeOf, ownOutcome: ownOutcome,
  };
}

/* ---------- ponte do Web Worker ----------
 * O app cria o worker a partir do texto de VCEngineFactory + VCWorkerMain,
 * então não depende de servidor (funciona até abrindo o arquivo direto). */
function VCWorkerMain(E, scope) {
  var current = 0;
  function post(m) { scope.postMessage(m); }
  scope.onmessage = function (ev) {
    var msg = ev.data;
    if (msg.type === "run") runSim(msg);
    else if (msg.type === "team") {
      try {
        var S = E.prepare(msg.input);
        post({ type: "team", id: msg.id, team: msg.team, result: E.analyzeTeam(S, msg.team) });
      } catch (e) { post({ type: "error", id: msg.id, error: String(e && e.stack || e) }); }
    } else if (msg.type === "math") {
      try {
        var S2 = E.prepare(msg.input);
        post({ type: "math", id: msg.id, math: E.mathStatus(S2) });
      } catch (e) { post({ type: "error", id: msg.id, error: String(e && e.stack || e) }); }
    } else if (msg.type === "history") runHistory(msg);
  };
  function runSim(msg) {
    current = msg.id;
    var S, sim;
    try { S = E.prepare(msg.input); sim = E.createSim(S, msg.seed); }
    catch (e) { post({ type: "error", id: msg.id, error: String(e && e.stack || e) }); return; }
    var total = msg.sims || 100000, chunk = msg.chunk || 10000, done = 0;
    var status = null;
    function step() {
      if (current !== msg.id) return; // substituído por um cálculo mais novo
      var c = Math.min(chunk, total - done);
      sim.run(c); done += c;
      if (done >= total && !msg.noMath) {
        try { status = E.mathStatus(S); } catch (e) { status = null; }
      }
      var summary = E.summarize(S, sim.state);
      summary.math = status;
      summary.model = { muH: S.model.muH, muA: S.model.muA, rho: S.model.rho, att: Array.from(S.model.att), def: Array.from(S.model.def), matches: S.model.matches };
      summary.remXg = S.rem.map(function (r) { return { id: r.id, xgH: r.xgH, xgA: r.xgA }; });
      post({ type: done >= total ? "done" : "progress", id: msg.id, tag: msg.tag, done: done, total: total, summary: summary });
      if (done < total) setTimeout(step, 0);
    }
    step();
  }
  function runHistory(msg) {
    var out = [];
    try {
      var posts = msg.input.matches.filter(function (m) { return m.state === "post"; }).length;
      var per = msg.perRound || 10, first = msg.fromRound || 28, sims = msg.sims || 20000;
      for (var r = first; r * per <= posts; r++) {
        var inp = Object.assign({}, msg.input, { cutoff: r * per, locks: {} });
        var S = E.prepare(inp), sim = E.createSim(S, 777 + r);
        sim.run(sims);
        var sum = E.summarize(S, sim.state);
        out.push({ round: r, rel: sum.rel, pos1: sum.pos.map(function (row) { return row[0]; }) });
        post({ type: "historyProgress", id: msg.id, round: r });
      }
      post({ type: "history", id: msg.id, rounds: out });
    } catch (e) { post({ type: "error", id: msg.id, error: String(e && e.stack || e) }); }
  }
}

if (typeof module !== "undefined" && module.exports) module.exports = { VCEngineFactory: VCEngineFactory, VCWorkerMain: VCWorkerMain };
