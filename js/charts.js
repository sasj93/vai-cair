/* Vai Cair! — gráficos em SVG puro.
 * Toda chance é desenhada na mesma escala fixa 0–100%, para que clubes e momentos
 * se comparem de relance. Texto usa a tinta do texto; a cor fica nas marcas. */
(function () {
  "use strict";

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // Linha de chance (0–100) com pontos opcionais de evento (gols).
  // pts: [{x: número, v: 0..1, label: string}]
  function chanceLine(pts, opts) {
    opts = opts || {};
    var W = opts.w || 260, H = opts.h || 120, padL = 26, padR = 8, padT = 8, padB = 20;
    var iw = W - padL - padR, ih = H - padT - padB;
    if (!pts.length) return "";
    var xs = pts.map(function (p) { return p.x; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    if (x1 === x0) x1 = x0 + 1;
    function X(x) { return padL + ((x - x0) / (x1 - x0)) * iw; }
    function Y(v) { return padT + (1 - v) * ih; }
    var hot = opts.hot != null ? opts.hot : pts[pts.length - 1].v >= 0.5;
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(opts.aria || "Evolução da chance de cair") + '">';
    [0, 0.5, 1].forEach(function (g) {
      s += '<line class="' + (g === 0 ? "base-l" : "grid-l") + '" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(g) + '" y2="' + Y(g) + '"/>';
      s += '<text class="axis-t" x="' + (padL - 5) + '" y="' + (Y(g) + 4) + '" text-anchor="end">' + Math.round(g * 100) + "</text>";
    });
    (opts.events || []).forEach(function (ev) {
      if (ev.x < x0 || ev.x > x1) return;
      s += '<line class="goal-mark" x1="' + X(ev.x) + '" x2="' + X(ev.x) + '" y1="' + padT + '" y2="' + (H - padB) + '" data-tip="' + esc(ev.label) + '"/>';
    });
    var d = "", area = "";
    pts.forEach(function (p, i) { d += (i ? "L" : "M") + X(p.x).toFixed(1) + " " + Y(p.v).toFixed(1); });
    area = d + "L" + X(pts[pts.length - 1].x).toFixed(1) + " " + Y(0) + "L" + X(pts[0].x).toFixed(1) + " " + Y(0) + "Z";
    s += '<path class="area-ink" d="' + area + '"/>';
    s += '<path class="' + (hot ? "line-z4" : "line-ink") + '" d="' + d + '"/>';
    var last = pts[pts.length - 1];
    s += '<circle class="' + (hot ? "dot-z4" : "dot-ink") + '" r="4.5" cx="' + X(last.x) + '" cy="' + Y(last.v) + '"/>';
    // rótulos do eixo x: primeiro e último
    if (opts.xFirst) s += '<text class="axis-t" x="' + padL + '" y="' + (H - 4) + '">' + esc(opts.xFirst) + "</text>";
    if (opts.xLast) s += '<text class="axis-t" x="' + (W - padR) + '" y="' + (H - 4) + '" text-anchor="end">' + esc(opts.xLast) + "</text>";
    // alvos de hover (maiores que a marca)
    var step = pts.length > 1 ? iw / (pts.length - 1) : iw;
    pts.forEach(function (p) {
      s += '<rect class="hit" x="' + (X(p.x) - step / 2) + '" y="' + padT + '" width="' + step + '" height="' + ih + '" data-tip="' + esc(p.label) + '"/>';
    });
    return s + "</svg>";
  }

  // Distribuição da posição final (colunas 1..20, escala fixa 0–100%).
  function posDist(row, relFrom, opts) {
    opts = opts || {};
    var n = row.length, W = opts.w || 640, H = opts.h || 170, padL = 30, padB = 22, padT = 8;
    var iw = W - padL - 4, ih = H - padT - padB, bw = iw / n;
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Probabilidade de cada posição final">';
    [0, 0.5, 1].forEach(function (g) {
      var y = padT + (1 - g) * ih;
      s += '<line class="' + (g === 0 ? "base-l" : "grid-l") + '" x1="' + padL + '" x2="' + (W - 4) + '" y1="' + y + '" y2="' + y + '"/>';
      s += '<text class="axis-t" x="' + (padL - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + Math.round(g * 100) + "%</text>";
    });
    var zx = padL + relFrom * bw;
    // zona do Z4: faixa sombreada com rótulo, para não ser confundida com uma barra
    s += '<rect x="' + zx + '" y="' + padT + '" width="' + (n - relFrom) * bw + '" height="' + ih + '" fill="#F7E3DD"/>';
    s += '<line stroke="var(--z4)" stroke-width="2" x1="' + zx + '" x2="' + zx + '" y1="' + padT + '" y2="' + (padT + ih) + '"/>';
    s += '<text class="axis-t" x="' + (zx + 6) + '" y="' + (padT + 14) + '" style="fill:var(--z4);font-weight:700;letter-spacing:.1em">Z4</text>';
    for (var i = 0; i < n; i++) {
      var v = row[i], h = Math.max(0, v * ih), x = padL + i * bw + 2, w = Math.min(24, bw - 4);
      x += (bw - 4 - w) / 2;
      if (h > 0) {
        var r = Math.min(4, h, w / 2), y = padT + ih - h;
        s += '<path class="posbar' + (i >= relFrom ? " z" : "") + '" d="M' + x + " " + (padT + ih) + "V" + (y + r) + "Q" + x + " " + y + " " + (x + r) + " " + y + "H" + (x + w - r) + "Q" + (x + w) + " " + y + " " + (x + w) + " " + (y + r) + "V" + (padT + ih) + 'Z"/>';
      }
      s += '<text class="axis-t" x="' + (padL + i * bw + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + (i + 1) + "º</text>";
      s += '<rect class="hit" x="' + (padL + i * bw) + '" y="' + padT + '" width="' + bw + '" height="' + ih + '" data-tip="' + esc((i + 1) + "º lugar: " + fmtP(v)) + '"/>';
    }
    return s + "</svg>";
  }

  function fmtP(v) {
    if (v <= 0) return "0%";
    if (v < 0.001) return "menos de 0,1%";
    if (v < 0.01) return (v * 100).toFixed(1).replace(".", ",") + "%";
    return Math.round(v * 100) + "%";
  }

  // Rampa sequencial de um tom (verde do placar), do claro ao escuro, sobre a placa.
  var RAMP = ["#E4E8DD", "#C6D6C9", "#9FBDA9", "#77A28A", "#4F866B", "#2E6A51", "#17503B", "#0E3B2C"];
  function heat(v) {
    if (v <= 0) return { bg: "transparent", fg: "transparent" };
    var t = Math.sqrt(Math.min(1, v)); // realça as pequenas chances
    var i = Math.min(RAMP.length - 1, Math.floor(t * RAMP.length));
    return { bg: RAMP[i], fg: i >= 4 ? "#F4F4EE" : "#0A1F17" };
  }

  // Grade ternária de cenários: cada célula é uma combinação de resultados.
  // vars: [{abbrH, abbrA}], status: array 0/1/2, weight: array
  function scenarioGrid(status, weight, vars, opts) {
    opts = opts || {};
    var nv = vars.length, total = status.length;
    var ax = scenarioAxes(nv), colVars = ax.cols, rowVars = ax.rows;
    var nc = Math.pow(3, colVars.length), nr = Math.pow(3, rowVars.length);
    var maxW = opts.maxW || 560;
    var cs = Math.max(6, Math.min(34, Math.floor((maxW - 40) / (nc + nc / 3))));
    function gapsBefore(k, levels) { var g = 0; for (var L = 1; L < levels; L++) g += Math.floor(k / Math.pow(3, L)) * (L === 1 ? 2 : 5); return g; }
    var headH = colVars.length ? 26 : 0, headW = rowVars.length ? 78 : 0;
    var W = headW + nc * cs + gapsBefore(nc - 1, colVars.length) + 2;
    var H = headH + nr * cs + gapsBefore(nr - 1, rowVars.length) + 2;
    var s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Grade com todas as combinações de resultados">';
    s += '<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#E7E7DD"/><line x1="0" y1="0" x2="0" y2="6" stroke="#0A1F17" stroke-width="2.4"/></pattern></defs>';
    function colOf(idx) { var c = 0; colVars.forEach(function (j) { c = c * 3 + Math.floor(idx / Math.pow(3, j)) % 3; }); return c; }
    function rowOf(idx) { var r = 0; rowVars.forEach(function (j) { r = r * 3 + Math.floor(idx / Math.pow(3, j)) % 3; }); return r; }
    // cabeçalhos do jogo mais externo de cada eixo
    if (colVars.length) {
      var span = Math.pow(3, colVars.length - 1), j0 = colVars[0];
      for (var b = 0; b < 3; b++) {
        var xa = headW + b * span * cs + gapsBefore(b * span, colVars.length);
        var wa = span * cs + gapsBefore(b * span + span - 1, colVars.length) - gapsBefore(b * span, colVars.length);
        s += '<text class="scen-lbl" x="' + (xa + wa / 2) + '" y="16" text-anchor="middle">' + esc(outLabel(vars[j0], b)) + "</text>";
      }
    }
    if (rowVars.length) {
      var spanR = Math.pow(3, rowVars.length - 1), r0 = rowVars[0];
      for (var bb = 0; bb < 3; bb++) {
        var ya = headH + bb * spanR * cs + gapsBefore(bb * spanR, rowVars.length);
        var ha = spanR * cs + gapsBefore(bb * spanR + spanR - 1, rowVars.length) - gapsBefore(bb * spanR, rowVars.length);
        s += '<text class="scen-lbl" x="4" y="' + (ya + ha / 2 + 4) + '">' + esc(outLabel(vars[r0], bb)) + "</text>";
      }
    }
    var best = -1, bestW = -1;
    for (var i = 0; i < total; i++) if (weight[i] > bestW) { bestW = weight[i]; best = i; }
    var cls = ["scen-safe", "scen-saldo", "scen-rel"];
    var bx = 0, by = 0;
    for (i = 0; i < total; i++) {
      var c = colOf(i), r = rowOf(i);
      var x = headW + c * cs + gapsBefore(c, colVars.length), y = headH + r * cs + gapsBefore(r, rowVars.length);
      var inset = cs >= 10 ? 1 : 0.5;
      s += '<rect class="scen-cell ' + cls[status[i]] + '" data-i="' + i + '" x="' + (x + inset) + '" y="' + (y + inset) + '" width="' + (cs - 2 * inset) + '" height="' + (cs - 2 * inset) + '"/>';
      if (i === best) { bx = x; by = y; }
    }
    if (best >= 0) s += '<rect class="scen-ring" x="' + (bx - 2) + '" y="' + (by - 2) + '" width="' + (cs + 4) + '" height="' + (cs + 4) + '"/>';
    return s + "</svg>";
  }
  function outLabel(v, o) { return o === 0 ? v.abbrH + " vence" : o === 1 ? "empate" : v.abbrA + " vence"; }
  // jogos nas colunas e nas linhas, do bloco mais externo para o mais interno
  function scenarioAxes(nv) {
    var cols = [], rows = [];
    for (var j = nv - 1; j >= 0; j--) ((nv - 1 - j) % 2 === 0 ? cols : rows).push(j);
    return { cols: cols, rows: rows };
  }

  window.VCCharts = { chanceLine: chanceLine, posDist: posDist, heat: heat, RAMP: RAMP, scenarioGrid: scenarioGrid, scenarioAxes: scenarioAxes, fmtP: fmtP, esc: esc };
})();
