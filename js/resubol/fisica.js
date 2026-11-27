/* Resubol — física do campinho (módulo puro, 2D: roda no navegador e no Node para testes).
 *
 * Campo retangular visto de cima, cercado por paredes. Embaixo, o gol do time do jogador (um buraco na
 * parede); em cima, o gol do adversário. A bola entra com força por um canhão no meio de uma das laterais
 * e vai batendo nas paredes até achar um gol. As paredes vão ficando onduladas (ondas que andam, sorteadas
 * a cada partida), então cada batida manda a bola para um lugar diferente.
 *
 * Coordenadas: x de -L/2 (esquerda) a L/2; y de -C/2 (gol do jogador) a C/2 (gol do adversário).
 * Partida: 30 s de bola rolando. Ainda 0 a 0 depois dos 12 s → os gols vão abrindo; empate aos 30 s → gol de ouro.
 */

export const CAMPO = {
  L: 16, C: 26,          // largura e comprimento
  raio: 0.5,             // bola
  gol: 3.0,              // largura do buraco do gol (a bola tem 1,0)
  trave: 0.22,           // raio das traves
  chanfro: 2.2,          // cantos cortados (a bola nunca fica presa no canto)
  onda: 1.35,            // quanto a parede avança para dentro, no máximo
  tempo: 30,             // segundos de jogo
};
const PASSO = 1 / 480;
const V_MIN = 21, V_MAX = 34, V_SAIDA = 29;
const suave = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// gerador sorteável (cada partida tem suas ondas)
function rng(semente) {
  let s = (semente >>> 0) % 2147483647 || 1;
  for (let k = 0; k < 12; k++) s = (s * 16807) % 2147483647;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

// As paredes: lados retos amostrados a cada 0,4 m (com ondas) e chanfros fixos nos cantos.
function montarParedes(rnd) {
  const { L, C, chanfro: c } = CAMPO, X = L / 2, Y = C / 2;
  const lado = (nome, a, b, n, ondula) => {
    const comp = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(2, Math.round(comp / 0.4));
    // três ondas por parede: comprimento de onda, velocidade e fase sorteados
    const ondas = ondula ? [0, 1, 2].map((j) => ({ f: (1.2 + rnd() * 2.6) * (j + 1) * 0.55, w: (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 1.6), fi: rnd() * Math.PI * 2, a: [1, 0.55, 0.3][j] })) : [];
    const pts = [];
    for (let i = 0; i <= k; i++) { const u = i / k; pts.push({ u, x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, d: 0, vd: 0 }); }
    return { nome, a, b, n, comp, pts, ondas };
  };
  const r2 = Math.SQRT1_2;
  return [
    lado("baixo", [-X + c, -Y], [X - c, -Y], [0, 1], true),
    lado("cantoBD", [X - c, -Y], [X, -Y + c], [-r2, r2], false),
    lado("direita", [X, -Y + c], [X, Y - c], [-1, 0], true),
    lado("cantoCD", [X, Y - c], [X - c, Y], [-r2, -r2], false),
    lado("cima", [X - c, Y], [-X + c, Y], [0, -1], true),
    lado("cantoCE", [-X + c, Y], [-X, Y - c], [r2, -r2], false),
    lado("esquerda", [-X, Y - c], [-X, -Y + c], [1, 0], true),
    lado("cantoBE", [-X, -Y + c], [-X + c, -Y], [r2, r2], false),
  ];
}

export function criarPartida(opts = {}) {
  const rnd = rng(opts.semente ?? Math.floor(Math.random() * 2147483646) + 1);
  const { L, C, raio, trave } = CAMPO, X = L / 2, Y = C / 2;
  const paredes = montarParedes(rnd);
  const estado = {
    t: 0,                      // tempo de bola rolando
    nos: 0, eles: 0,           // nos = time do jogador (ataca para cima)
    fase: "saida",             // saida | jogo | gol | fim
    ouro: false,               // prorrogação com gol de ouro
    larguraGol: CAMPO.gol,
    eventos: [],
    vencedor: null,
  };
  const bola = { x: 0, y: 0, vx: 0, vy: 0, ativa: false, rede: null };
  // ociosa: sem bola (tela de espera), só as paredes respirando
  let espera = opts.ociosa ? Infinity : 0.9, ladoSaida = rnd() < 0.5 ? -1 : 1, tOnda = 0;

  // amplitude das ondas: as paredes "vão ficando" onduladas nos primeiros 6 s
  const amplitude = () => CAMPO.onda * (0.25 + 0.75 * suave(estado.t / 6));
  // perto do gol e dos cantos a parede fica reta (o buraco continua limpo); no meio das laterais também (canhão)
  function envelope(p, w) {
    const ate = (x) => suave(x / 2.2);
    let e = ate(Math.min(p.u, 1 - p.u) * w.comp);
    if (w.nome === "baixo" || w.nome === "cima") e *= suave((Math.abs(p.x) - estado.larguraGol / 2 - 0.7) / 2.2);
    if (w.nome === "esquerda" || w.nome === "direita") e *= suave((Math.abs(p.y) - 1.3) / 1.8);
    return e;
  }
  function atualizarParedes(t, dt) {
    const A = amplitude();
    for (const w of paredes) {
      if (!w.ondas.length) continue;
      for (const p of w.pts) {
        let s = 0;
        for (const o of w.ondas) s += o.a * Math.sin(o.f * Math.PI * 2 * p.u + o.w * t + o.fi);
        const d = A * envelope(p, w) * (0.5 + 0.5 * (s / 1.85));
        p.vd = dt > 0 ? (d - p.d) / dt : 0; p.d = d;
      }
    }
  }
  const posicao = (w, p) => [p.x + w.n[0] * p.d, p.y + w.n[1] * p.d];

  // gols: se ainda está 0 a 0, abrem devagar dos 12 s até o fim (2,3× aos 30 s); no gol de ouro ficam 1,6× e
  // seguem abrindo até 2,4×
  function larguraDoGol() {
    let k = 1;
    if (estado.nos + estado.eles === 0) k = 1 + 1.3 * suave((estado.t - 12) / 18);
    if (estado.ouro) k = Math.max(k, 1.6 + 0.8 * suave((estado.t - CAMPO.tempo) / 10));
    return CAMPO.gol * k;
  }
  // segmento é de parede se não estiver dentro do buraco do gol
  const noBuraco = (w, x) => (w.nome === "baixo" || w.nome === "cima") && Math.abs(x) < estado.larguraGol / 2;

  function colidirSegmento(ax, ay, bx, by, vax, vay, vbx, vby) {
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
    let u = l2 > 0 ? ((bola.x - ax) * ex + (bola.y - ay) * ey) / l2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const qx = ax + ex * u, qy = ay + ey * u, dx = bola.x - qx, dy = bola.y - qy, d = Math.hypot(dx, dy);
    if (d >= raio || d < 1e-9) return false;
    const mx = dx / d, my = dy / d, wx = vax + (vbx - vax) * u, wy = vay + (vby - vay) * u;
    const rvx = bola.vx - wx, rvy = bola.vy - wy, vn = rvx * mx + rvy * my;
    bola.x = qx + mx * raio; bola.y = qy + my * raio;
    if (vn < 0) {
      // quique: devolve a velocidade relativa à parede (que pode estar vindo para cima da bola)
      const e = 0.9, tx = -my, ty = mx, vt = rvx * tx + rvy * ty;
      bola.vx = wx + (rvx - (1 + e) * vn * mx) - vt * tx * 0.04;
      bola.vy = wy + (rvy - (1 + e) * vn * my) - vt * ty * 0.04;
      return true;
    }
    return false;
  }
  function colidirTrave(px, py) {
    const dx = bola.x - px, dy = bola.y - py, d = Math.hypot(dx, dy), lim = raio + trave;
    if (d >= lim || d < 1e-9) return false;
    const mx = dx / d, my = dy / d, vn = bola.vx * mx + bola.vy * my;
    bola.x = px + mx * lim; bola.y = py + my * lim;
    if (vn < 0) { bola.vx -= 1.85 * vn * mx; bola.vy -= 1.85 * vn * my; return true; }
    return false;
  }

  function sair() {
    // o canhão do meio da lateral dispara a bola para dentro, num ângulo sorteado (nunca reto para um gol)
    const ang = (rnd() * 2 - 1) * 1.0, sinal = rnd() < 0.5 ? -1 : 1;
    const dirx = -ladoSaida * Math.cos(ang), diry = Math.sin(ang) + sinal * 0.08;
    bola.x = ladoSaida * (X - raio - 0.15); bola.y = 0;
    bola.vx = dirx * V_SAIDA; bola.vy = diry * V_SAIDA; bola.ativa = true; bola.rede = null;
    estado.eventos.push({ tipo: "saida", t: estado.t, lado: ladoSaida });
    ladoSaida = -ladoSaida;
    estado.fase = "jogo";
  }

  function gol(quem) {
    if (quem === "nos") estado.nos++; else estado.eles++;
    estado.eventos.push({ tipo: "gol", t: estado.t, quem, nos: estado.nos, eles: estado.eles, ouro: estado.ouro });
    bola.rede = quem === "nos" ? 1 : -1;
    estado.fase = "gol"; espera = 1.8;
    if (estado.ouro) terminar();
  }
  function terminar() {
    estado.fase = "fim";
    estado.vencedor = estado.nos > estado.eles ? "nos" : "eles";
    estado.eventos.push({ tipo: "fim", t: estado.t, nos: estado.nos, eles: estado.eles, ouro: estado.ouro });
  }

  let ultimaBatida = 0;
  function subpasso(dt) {
    if (estado.fase === "jogo") estado.t += dt;
    tOnda += dt; // as ondas andam sempre (inclusive na comemoração do gol); a amplitude cresce com o jogo
    estado.larguraGol = larguraDoGol();
    atualizarParedes(tOnda, dt);
    if (estado.fase === "fim" && !bola.rede) return;

    if (bola.rede) {
      // dentro do gol: a rede segura a bola
      bola.x += bola.vx * dt; bola.y += bola.vy * dt;
      bola.vx *= 1 - 6 * dt; bola.vy *= 1 - 6 * dt;
      const fundo = Y + 1.7 - raio, g2 = estado.larguraGol / 2 + 0.2 - raio;
      if (Math.abs(bola.y) > fundo) { bola.y = Math.sign(bola.y) * fundo; bola.vy *= -0.3; }
      if (Math.abs(bola.x) > g2) { bola.x = Math.sign(bola.x) * g2; bola.vx *= -0.3; }
      return;
    }
    if (estado.fase !== "jogo") return;

    bola.x += bola.vx * dt; bola.y += bola.vy * dt;
    // atrito leve; a bola nunca "morre" (abaixo de V_MIN ganha embalo) e nunca passa de V_MAX
    let v = Math.hypot(bola.vx, bola.vy);
    let k = 1 - 0.05 * dt;
    if (v < V_MIN) k = 1 + (V_MIN / Math.max(v, 1) - 1) * Math.min(1, 3 * dt);
    if (v > V_MAX) k = V_MAX / v;
    bola.vx *= k; bola.vy *= k;

    let bateu = false;
    for (const w of paredes) {
      // descarta a parede inteira se a bola está longe dela
      const nx = w.n[0], ny = w.n[1], dist = (bola.x - w.a[0]) * nx + (bola.y - w.a[1]) * ny;
      if (dist > CAMPO.onda + raio + 0.3) continue;
      for (let i = 0; i < w.pts.length - 1; i++) {
        const p = w.pts[i], q = w.pts[i + 1];
        if (noBuraco(w, (p.x + q.x) / 2)) continue;
        const [ax, ay] = posicao(w, p), [bx, by] = posicao(w, q);
        const minx = Math.min(ax, bx) - raio, maxx = Math.max(ax, bx) + raio, miny = Math.min(ay, by) - raio, maxy = Math.max(ay, by) + raio;
        if (bola.x < minx || bola.x > maxx || bola.y < miny || bola.y > maxy) continue;
        if (colidirSegmento(ax, ay, bx, by, nx * p.vd, ny * p.vd, nx * q.vd, ny * q.vd)) bateu = true;
      }
    }
    const g2 = estado.larguraGol / 2;
    for (const [px, py] of [[-g2, Y], [g2, Y], [-g2, -Y], [g2, -Y]]) if (colidirTrave(px, py)) estado.eventos.push({ tipo: "trave", t: estado.t, gol: py > 0 ? "nos" : "eles" });
    if (bateu && estado.t - ultimaBatida > 0.05) { ultimaBatida = estado.t; estado.eventos.push({ tipo: "batida", t: estado.t }); }

    // passou pelo buraco?
    if (bola.y > Y + raio * 0.3 && Math.abs(bola.x) < g2) gol("nos");
    else if (bola.y < -Y - raio * 0.3 && Math.abs(bola.x) < g2) gol("eles");
    // rede de segurança: bola fora do campo sem ser gol volta para o meio
    else if (Math.abs(bola.x) > X + 1 || Math.abs(bola.y) > Y + 1) { bola.x = 0; bola.y = 0; }

    if (estado.fase === "jogo" && estado.t >= CAMPO.tempo && !estado.ouro) {
      if (estado.nos !== estado.eles) terminar();
      else { estado.ouro = true; estado.eventos.push({ tipo: "ouro", t: estado.t }); }
    }
  }

  // avança dt segundos (em subpassos de 1/480 s); fora de jogo, conta a espera da saída de bola
  let acumulado = 0;
  function avancar(dt) {
    acumulado += dt;
    while (acumulado >= PASSO) {
      acumulado -= PASSO;
      if (estado.fase === "saida" || estado.fase === "gol") {
        espera -= PASSO;
        if (espera <= 0 && estado.fase === "saida") sair();
        else if (espera <= 0 && estado.fase === "gol") { bola.ativa = false; bola.rede = null; estado.fase = "saida"; espera = 0.7; }
      }
      subpasso(PASSO);
    }
  }

  atualizarParedes(0, 0);
  return { estado, bola, paredes, avancar, posicao, CAMPO };
}
