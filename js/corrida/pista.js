/* Queda Livre — gerador da pista (módulo puro: roda no navegador e no Node).
 *
 * A pista é uma sequência de CALHAS (descritas por uma "tartaruga": comprimento, curvatura,
 * inclinação e largura) ligadas por FUNIS giratórios: a calha chega tangente à borda, a bolinha
 * gira em espiral num perfil de poço gravitacional e cai por um buraco onde só passa uma por vez;
 * um tubo a leva à calha seguinte, logo abaixo.
 *
 * No meio do percurso, no lugar de um funil, a CENTRÍFUGA: um disco inclinado para o centro, com pás, que
 * gira rápido (a força centrífuga prende as bolinhas na parede de fora) e de tempos em tempos quase para —
 * só então elas escorregam para o ralo do centro. Quem chega na frente fica girando até a próxima parada;
 * o pelotão alcança, entra junto e a saída é sorteada pela física.
 *
 * Saídas: amostras do eixo (com base local inclinada nas curvas), malhas de desenho e de colisão,
 * obstáculos (pinos, hélices, pistões, rebatedores, defletores, martelos, bate-estacas), largada,
 * chegada e a função de progresso (s, em metros, ao longo da pista).
 */

export const RAIO_BOLA = 0.45;
export const LARG_LARGADA = 25;   // 20 bolinhas lado a lado (1,2 m de raia cada)
const PAREDE = 1.7;   // altura das paredes da calha
const CASCA = 0.35;   // espessura da casca
const FILETE = 0.45;  // arredondamento fundo/parede
const BORDA = 1.1;    // altura da borda dos funis
const TIGELA = 0.9;   // quanto a superfície do funil sobe perto da borda (segura as bolinhas rápidas)
const L_FUNIL = 18;   // quanto um funil "vale" na contagem de progresso (m)
const G = 9.81;
const RH = 17;        // raio da espiral

// ---------- vetores e quaternions ----------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => a + (b - a) * t;
const suave = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function quatDaBase(X, Y, Z) {
  const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2];
  const tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  const l = Math.hypot(x, y, z, w);
  return { x: x / l, y: y / l, z: z / l, w: w / l };
}
export function quatMul(a, b) {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}
export const quatEixoY = (ang) => ({ x: 0, y: Math.sin(ang / 2), z: 0, w: Math.cos(ang / 2) });
export const quatEixoZ = (ang) => ({ x: 0, y: 0, z: Math.sin(ang / 2), w: Math.cos(ang / 2) });

// malha com triângulos orientados pela normal desejada
function novaMalha() { return { pos: [], cor: [], idx: [] }; }
function vert(m, p, c) { m.pos.push(p[0], p[1], p[2]); if (c) m.cor.push(c[0], c[1], c[2]); return m.pos.length / 3 - 1; }
function tri(m, a, b, c, desejada) {
  const P = (i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
  const n = cross(sub(P(b), P(a)), sub(P(c), P(a)));
  if (dot(n, desejada) < 0) m.idx.push(a, c, b); else m.idx.push(a, b, c);
}

// ---------- os trechos ----------
// Cada trecho: L (m), slope (inclinação), k (curvatura), w (largura), parede (altura) e obstáculos.
// Conectores: { funil } (cone giratório; só passa 1 bolinha por vez) e { salto } (voo até a área de pouso).
function trechos() {
  const de = (w0, w1, k = 6) => (u) => lerp(w0, w1, suave(u * k));
  const curvaS = (amp, ondas) => (u) => amp * Math.sin(2 * Math.PI * u * ondas) * suave(u * 5) * suave((1 - u) * 5);
  return [
    { nome: "Largada", L: 12, slope: 0.06, k: () => 0, w: () => LARG_LARGADA },
    { nome: "Ladeira", L: 46, slope: (u) => 0.06 + 0.39 * suave(u / 0.22) - 0.33 * suave((u - 0.72) / 0.28), k: () => 0, w: de(LARG_LARGADA, 9, 1) },
    { nome: "Serpentina", L: 92, slope: 0.1, k: curvaS(0.066, 2), w: de(9, 7, 4), bumps: [0.3, 0.55, 0.8], chicanes: { ini: 14, passo: 13 } },
    { nome: "Floresta de pinos", L: 76, slope: 0.15, k: () => 0, w: (u) => (u < 0.8 ? lerp(7, 13, suave(u * 7)) : lerp(13, 5.6, suave((u - 0.8) / 0.2))),
      pinos: { ini: 11, ate: 0.74, passoL: 3.1, passoLat: 2.4, dentes: true } },
    { nome: "Redemoinho", funil: { Rr: 7.5, rh: 0.74, D: 4.0, lado: 1 } },
    // espiral com dentes alternados (obrigam a cruzar a pista: ultrapassagens), pinos soltos, lombadas e duas hélices
    { nome: "Espiral", L: 1.5 * 2 * Math.PI * RH + 30, slope: 0.095,
      k: (u, L) => { const s = u * L; return Math.min(suave((s - 4) / 15), suave((L - s) / 15)) / RH; }, w: () => 6.8,
      bumps: [0.14, 0.3, 0.58, 0.86], chicanes: { ini: 12, passo: 11, pinos: true }, helices: [0.44, 0.72] },
    { nome: "Hélices", L: 70, slope: 0.085, k: () => 0, w: de(6.8, 8, 8), helices: [0.18, 0.42, 0.66, 0.88] },
    { nome: "Trampolim", L: 52, slope: 0.12, k: () => 0, w: de(8, 7, 6), rampa: 8 },
    { nome: "Salto", salto: { queda: 6.5 } },
    { nome: "Pouso", L: 34, slope: 0.07, k: () => 0, w: (u) => lerp(14, 8, suave((u - 0.35) / 0.65)), parede: 3.4 },
    { nome: "Ziguezague", L: 72, slope: 0.12, k: () => 0, w: () => 8, defletores: true },
    { nome: "Cortinas", L: 58, slope: 0.12, k: () => 0, w: de(8, 7, 5), cortinas: [0.22, 0.42, 0.62, 0.82] },
    { nome: "Escadaria", L: 72, slope: 0.14, k: () => 0, w: (u) => (u < 0.84 ? lerp(7, 8, suave(u * 6)) : lerp(8, 5.6, suave((u - 0.84) / 0.16))), degrau: 6.5 },
    // centrífuga: a 1,05 rad/s a força centrífuga prende as bolinhas na parede. A primeira a chegar gira 22 s
    // sozinha (o pelotão alcança); depois freia em 1 s, fica 5 s quase parada (o lote escorrega para o ralo),
    // acelera em 1,2 s e repete a cada 8 s enquanto houver bolinha. Inclinação de 12°; 6 pás; parede de 2 m, sem aba
    // (a aba esconderia da câmera justamente as bolinhas grudadas na parede).
    { nome: "Centrífuga", funil: { Rr: 8, rh: 0.74, D: 2, lado: -1,
      centrifuga: { rHub: 1.7, inclin: 0.21, pas: 6, altPa: 0.8, parede: 2.0, wRapido: 1.05, wLento: 0.1, tPrimeira: 22, tRapido: 8, tFreia: 1.0, tLento: 5.0, tAcelera: 1.2 } } },
    { nome: "Martelos", L: 72, slope: 0.09, k: () => 0, w: de(7, 8, 4), martelos: [0.24, 0.5, 0.76] },
    { nome: "Pachinko", L: 58, slope: (u) => 0.1 + 0.3 * suave(u / 0.2) - 0.3 * suave((u - 0.82) / 0.18), k: () => 0, w: de(8, 12, 6),
      pinos: { ini: 9, ate: 0.8, passoL: 2.0, passoLat: 2.0, dentes: true } },
    { nome: "Moinhos", L: 70, slope: 0.09, k: () => 0, w: de(12, 10, 6), moinhos: [0.25, 0.55, 0.85] },
    { nome: "Bifurcação", L: 66, slope: 0.1, k: () => 0, w: () => 10, divisoria: [0.12, 0.9] },
    { nome: "Pistões", L: 76, slope: 0.1, k: () => 0, w: de(10, 7.5, 6), pistoes: [0.25, 0.5, 0.75] },
    { nome: "Curvas", L: 96, slope: 0.1, k: curvaS(0.085, 2), w: () => 7.5, bumps: [0.25, 0.5, 0.75], chicanes: { ini: 12, passo: 12, pinos: true } },
    { nome: "Rebatedores", L: 82, slope: 0.11, k: () => 0, w: (u) => lerp(7.5, 12, suave(u * 7)), rebatedores: true },
    // Encruzilhada: uma ilha alta divide a pista em dois caminhos (catracas à esquerda, bate-estacas à direita);
    // eles se reencontram, a calha afunila e cai no Buraco Negro
    { nome: "Encruzilhada", L: 86, slope: 0.1, k: () => 0, w: (u) => (u < 0.08 ? lerp(12, 14, suave(u / 0.08)) : u < 0.86 ? 14 : lerp(14, 5.6, suave((u - 0.86) / 0.14))),
      ilha: { de: 0.1, ate: 0.78, largura: 3 } },
    // Buraco Negro: segunda centrífuga, escura, depois da Encruzilhada — reagrupa quem disparou na reta final
    { nome: "Buraco Negro", funil: { Rr: 7, rh: 0.74, D: 2, lado: 1,
      centrifuga: { rHub: 1.7, inclin: 0.21, pas: 5, altPa: 0.8, parede: 2.0, wRapido: 1.1, wLento: 0.1, tPrimeira: 18, tRapido: 4, tFreia: 1.0, tLento: 6.0, tAcelera: 1.2, tema: "escuro" } } },
    { nome: "Salto final", L: 46, slope: 0.12, k: () => 0, w: de(6.5, 7, 6), rampa: 8 },
    { nome: "Voo", salto: { queda: 6.5 } },
    { nome: "Pouso final", L: 30, slope: 0.07, k: () => 0, w: (u) => lerp(14, 8, suave((u - 0.35) / 0.65)), parede: 3.4 },
    // reta final: rápida, mas com lances que mudam tudo — flíperes (lançam para a frente quem está ao lado) e
    // muralhas (fileira de estacas com um vão que corre de um lado para o outro)
    { nome: "Reta final", L: 96, slope: 0.08, k: () => 0, w: () => 9, flipers: [0.13, 0.47], muralhas: [0.3, 0.64], chegada: 0.86 },
    { nome: "Chegada", L: 38, slope: 0.0, k: () => 0, w: de(8, 15, 2.5), fim: true },
  ];
}

const CORES = {
  piso: [0.914, 0.902, 0.847], piso2: [0.82, 0.83, 0.77], parede: [0.11, 0.35, 0.27], casca: [0.045, 0.19, 0.145], borda: [0.957, 0.957, 0.933],
  funil: [0.93, 0.925, 0.88], funil2: [0.11, 0.35, 0.27], tubo: [0.08, 0.27, 0.2],
};

// ---------- rotor da centrífuga ----------
// Disco em anel inclinado para o centro + pás radiais, em coordenadas locais (origem no centro do funil, na
// altura da borda). A física gira esse corpo; o desenho acompanha.
function montarRotor(f) {
  const CF = f.centrifuga, tg = Math.tan(CF.inclin), r0 = CF.rHub + 0.03, r1 = f.Rr - 0.1, nR = 14, nA = 120;
  const yL = (r) => -tg * (f.Rr - r);
  const des = novaMalha(), col = novaMalha(), cima = [0, 1, 0], baixo = [0, -1, 0];
  const escuro = CF.tema === "escuro";
  const claro = escuro ? [0.13, 0.15, 0.14] : [0.93, 0.925, 0.88], verde = escuro ? [0.05, 0.12, 0.09] : [0.62, 0.78, 0.68];
  const setor = (ang) => Math.floor((((ang % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / ((2 * Math.PI) / CF.pas) + 0.5) % 2;
  const gT = [], gC = [], gB = [];
  for (let j = 0; j <= nR; j++) {
    const r = r0 + ((r1 - r0) * j) / nR, rowT = [], rowC = [], rowB = [];
    for (let a = 0; a < nA; a++) {
      const ang = (a / nA) * Math.PI * 2, x = Math.cos(ang) * r, z = Math.sin(ang) * r;
      // anéis concêntricos finos no desenho: dá para ver o disco girando mesmo de longe
      const faixaAnel = j % 4 === 3;
      rowT.push(vert(des, [x, yL(r), z], faixaAnel ? (escuro ? [0.98, 0.7, 0.0] : CORES.funil2) : setor(ang) ? verde : claro));
      rowC.push(vert(col, [x, yL(r), z]));
      rowB.push(vert(des, [x, yL(r) - 0.28, z], CORES.casca));
    }
    gT.push(rowT); gC.push(rowC); gB.push(rowB);
  }
  for (let j = 0; j < nR; j++) for (let a = 0; a < nA; a++) {
    const a2 = (a + 1) % nA;
    tri(des, gT[j][a], gT[j][a2], gT[j + 1][a], cima); tri(des, gT[j][a2], gT[j + 1][a2], gT[j + 1][a], cima);
    tri(col, gC[j][a], gC[j][a2], gC[j + 1][a], cima); tri(col, gC[j][a2], gC[j + 1][a2], gC[j + 1][a], cima);
    tri(des, gB[j][a], gB[j][a2], gB[j + 1][a], baixo); tri(des, gB[j][a2], gB[j + 1][a2], gB[j + 1][a], baixo);
  }
  // bordas do disco (de dentro e de fora)
  for (const [j, sinal] of [[0, -1], [nR, 1]]) for (let a = 0; a < nA; a++) {
    const a2 = (a + 1) % nA, ang = ((a + 0.5) / nA) * Math.PI * 2, n = [Math.cos(ang) * sinal, 0, Math.sin(ang) * sinal];
    tri(des, gT[j][a], gT[j][a2], gB[j][a], n); tri(des, gT[j][a2], gB[j][a2], gB[j][a], n);
  }
  // pás: retas do miolo até perto da parede, assentadas no disco inclinado
  const pas = [], pr0 = CF.rHub + 0.2, pr1 = f.Rr - 0.2, rm = (pr0 + pr1) / 2, L = Math.hypot(pr1 - pr0, tg * (pr1 - pr0));
  for (let k = 0; k < CF.pas; k++) {
    const a = (k / CF.pas) * Math.PI * 2;
    const X = norm([Math.cos(a), tg, Math.sin(a)]), Z = [-Math.sin(a), 0, Math.cos(a)], Y = norm(cross(Z, X));
    const c = add([Math.cos(a) * rm, yL(rm), Math.sin(a) * rm], mul(Y, CF.altPa / 2));
    pas.push({ pos: c, q: quatDaBase(X, Y, Z), meio: [L / 2, CF.altPa / 2, 0.1] });
  }
  return { origem: [f.centro[0], f.yRim, f.centro[2]], sinal: -f.lado, desenho: des, colisao: col, pas };
}

// ---------- construção ----------
export function construirPista(opts = {}) {
  const DS = opts.ds || 0.4;
  const Y0 = opts.y0 || 260;
  const TR = trechos();

  // 1) tartaruga + funis
  const pts = [], info = [], runs = [], funis = [], saltos = [], secoes = [];
  let x = 0, y = Y0, z = 0, h = 0, s = 0, runIni = 0, posFunil = false;
  for (const tr of TR) {
    if (tr.funil) {
      const F = tr.funil, CF = F.centrifuga, iE = pts.length - 1, E = pts[iE], hE = info[iE].h, wE = info[iE].w;
      runs.push({ i0: runIni, i1: iE });
      const floorY = E[1] + info[iE].off;
      const dir = [Math.cos(hE), 0, Math.sin(hE)], perp = [-Math.sin(hE), 0, Math.cos(hE)];
      const d = F.Rr - wE / 2 - 0.45;
      const alturaBorda = CF ? CF.parede : BORDA;
      const yRim = floorY - alturaBorda - 0.45;
      const centro = [E[0] + perp[0] * F.lado * d, yRim, E[2] + perp[2] * F.lado * d];
      // perfil: tigela perto da borda + poço gravitacional (gira cada vez mais rápido) e, nos últimos 2,2 m,
      // um cone reto de 39°: em parede inclinada duas bolinhas não conseguem se escorar sobre o buraco
      const rT = 2.2, sT = 0.8, Dw = F.D * 0.55;
      const hPoco = (r) => yRim - Dw * ((1 / r - 1 / F.Rr) / (1 / rT - 1 / F.Rr)) - TIGELA * (1 - Math.pow(r / F.Rr, 6));
      const hT = hPoco(rT);
      let prof = (r) => (r >= rT ? hPoco(r) : hT - sT * (rT - r));
      if (CF) {
        // centrífuga: disco reto inclinado para o centro (gira) e, no miolo, garganta fixa de 39° até o ralo
        const tg = Math.tan(CF.inclin), hAnel = (r) => yRim - tg * (F.Rr - r), hHub = hAnel(CF.rHub);
        prof = (r) => (r >= CF.rHub ? hAnel(r) : hHub - 0.81 * (CF.rHub - r));
      }
      const yFuro = prof(F.rh), yOut = yFuro - 3.4;
      const sIn = info[iE].s + DS;
      const f = { nome: tr.nome, ...F, ...(CF ? { D: yRim - yFuro } : {}), borda: alturaBorda, centro, yRim, yFuro, yOut, sIn, sOut: sIn + L_FUNIL, iE, dir, perp, entrada: E, prof };
      funis.push(f);
      secoes.push({ nome: tr.nome, s0: sIn, s1: sIn + L_FUNIL, tr, funil: f });
      // a próxima calha começa 2,5 m antes do centro (o chão cobre todo o tubo; a parede de trás fica fora dele)
      // e segue na mesma direção; o fundo passa pelo centro na altura yOut
      x = centro[0] - dir[0] * 2.5; z = centro[2] - dir[2] * 2.5; y = yOut + 2.5 * 0.09; s = sIn + L_FUNIL; h = hE;
      runIni = pts.length; posFunil = true;
      continue;
    }
    if (tr.salto) {
      // a calha termina em rampa: a bolinha voa e cai na área de pouso, que começa 2,5 m ANTES da borda
      // (embaixo dela) para pegar até quem escorrega devagar
      const iE = pts.length - 1, E = pts[iE], hE = info[iE].h;
      runs.push({ i0: runIni, i1: iE });
      const floorY = E[1] + info[iE].off;
      const dir = [Math.cos(hE), 0, Math.sin(hE)], perp = [-Math.sin(hE), 0, Math.cos(hE)];
      const yPouso = floorY - tr.salto.queda, sl0 = info[iE].s;
      const sa = { nome: tr.nome, borda: [E[0], floorY, E[2]], dir, perp, sLanc: sl0, yPouso, iE, largura: info[iE].w };
      saltos.push(sa);
      secoes.push({ nome: tr.nome, s0: sl0, s1: sl0 + DS, tr, salto: sa });
      x = E[0] - dir[0] * 2.5; z = E[2] - dir[2] * 2.5; y = yPouso + 2.5 * 0.07; s = sl0 + DS; h = hE;
      runIni = pts.length;
      continue;
    }
    const n = Math.max(2, Math.round(tr.L / DS));
    const s0 = s;
    secoes.push({ nome: tr.nome, s0, s1: s0 + tr.L, tr });
    for (let i = 0; i < n; i++) {
      const u = i / n, sl = u * tr.L;
      const kappa = tr.k(u, tr.L);
      let incl = typeof tr.slope === "function" ? tr.slope(u) : tr.slope;
      if (posFunil && sl < 6.5) incl += 0.16 * (1 - suave(sl / 6)); // área de pouso mais íngreme: quem cai do funil sai logo
      let off = 0;
      if (tr.bumps) for (const b of tr.bumps) off += 0.38 * Math.exp(-Math.pow((sl - b * tr.L) / 1.6, 2));
      if (tr.degrau) { const q = sl / tr.degrau, a = 0.55; off += a * tr.slope * tr.degrau * (q - Math.floor(q) - 0.5); }
      if (tr.rampa && sl > tr.L - tr.rampa) off += 1.7 * Math.pow((sl - (tr.L - tr.rampa)) / tr.rampa, 2); // trampolim
      pts.push([x, y, z]);
      info.push({ s, k: kappa, w: tr.w(u), off, slope: incl, h, sec: secoes.length - 1, parede: tr.parede || PAREDE });
      h += kappa * DS;
      x += Math.cos(h) * DS; z += Math.sin(h) * DS; y -= incl * DS;
      s += DS;
    }
    posFunil = false;
  }
  pts.push([x, y, z]); info.push({ s, k: 0, w: info[info.length - 1].w, off: 0, slope: 0, h, sec: secoes.length - 1, parede: PAREDE });
  runs.push({ i0: runIni, i1: pts.length - 1 });
  const N = pts.length;
  const runDe = new Int32Array(N);
  runs.forEach((r, k) => { for (let i = r.i0; i <= r.i1; i++) runDe[i] = k; });

  // 2) base local por amostra (vizinhos só dentro do mesmo trecho), inclinação lateral nas curvas
  const C = pts, Tg = [], R = [], Nn = [];
  for (let i = 0; i < N; i++) {
    const r = runs[runDe[i]];
    const a = pts[Math.max(r.i0, i - 1)], b = pts[Math.min(r.i1, i + 1)];
    const t = norm(sub(b, a));
    const r0 = norm([-t[2], 0, t[0]]);
    const n0 = cross(r0, t);
    // inclinação lateral moderada (projeto para 6,5 m/s, máx. 18°): curva inclinada demais prende bolinha lenta no canto de dentro
    const bank = Math.max(-0.32, Math.min(0.32, Math.atan((6.5 * 6.5 * info[i].k) / G)));
    const cb = Math.cos(bank), sb = Math.sin(bank);
    Tg.push(t);
    R.push(norm(sub(mul(r0, cb), mul(n0, sb))));
    Nn.push(norm(add(mul(n0, cb), mul(r0, sb))));
  }
  const ponto = (i, lx, ly) => add(add(C[i], mul(R[i], lx)), mul(Nn[i], ly + info[i].off));

  // 3) perfil da calha
  function perfil(i) {
    const W = info[i].w / 2, f = Math.min(FILETE, W * 0.3), q = [], P = info[i].parede;
    q.push([-W, P]); q.push([-W, f]);
    for (let a = 1; a < 4; a++) { const ang = (Math.PI / 2) * (a / 4); q.push([-W + f - f * Math.cos(ang), f - f * Math.sin(ang)]); }
    q.push([-W + f, 0]); q.push([W - f, 0]);
    for (let a = 1; a < 4; a++) { const ang = (Math.PI / 2) * (1 - a / 4); q.push([W - f + f * Math.cos(ang), f - f * Math.sin(ang)]); }
    q.push([W, f]); q.push([W, P]);
    const interno = q.length;
    q.push([W + CASCA, P]); q.push([W + CASCA, -CASCA]); q.push([-W - CASCA, -CASCA]); q.push([-W - CASCA, P]);
    return { q, interno };
  }
  const perfis = []; for (let i = 0; i < N; i++) perfis.push(perfil(i));
  const nq = perfis[0].q.length, nInt = perfis[0].interno;

  // 4) desenho: uma faixa por segmento do perfil, por trecho
  const desenho = { pos: [], cor: [], idx: [] };
  for (const r of runs) {
    for (let k = 0; k < nq; k++) {
      const k2 = (k + 1) % nq, base = desenho.pos.length / 3;
      for (let i = r.i0; i <= r.i1; i++) {
        const pa = perfis[i].q[k], pb = perfis[i].q[k2];
        desenho.pos.push(...ponto(i, pa[0], pa[1]), ...ponto(i, pb[0], pb[1]));
        let c;
        if (k < nInt - 1) c = (pa[1] + pb[1]) / 2 < 0.2 ? (Math.floor(info[i].s / 8) % 2 ? CORES.piso2 : CORES.piso) : CORES.parede;
        else if (k === nInt - 1 || k === nq - 1) c = CORES.borda;
        else c = CORES.casca;
        desenho.cor.push(...c, ...c);
      }
      for (let j = 0; j < r.i1 - r.i0; j++) {
        const a = base + j * 2, b = a + 1, c2 = a + 2, d = a + 3;
        desenho.idx.push(a, b, c2, b, d, c2);
      }
    }
  }

  // 5) colisão: superfície interna, meia resolução, paredes 0,8 m mais altas (invisíveis)
  const colisao = { pos: [], idx: [] };
  for (const r of runs) {
    const am = [];
    for (let i = r.i0; i <= r.i1; i += 2) am.push(i);
    if (am[am.length - 1] !== r.i1) am.push(r.i1);
    const base = colisao.pos.length / 3;
    for (const i of am) for (let k = 0; k < nInt; k++) { const p = perfis[i].q[k]; colisao.pos.push(...ponto(i, p[0], p[1] + (p[1] >= info[i].parede - 1e-6 ? 0.8 : 0))); }
    for (let j = 0; j < am.length - 1; j++) for (let k = 0; k < nInt - 1; k++) {
      const a = base + j * nInt + k, b = a + 1, c = a + nInt, d = c + 1;
      colisao.idx.push(a, b, c, b, d, c);
    }
  }

  // 6) funis: cone (poço gravitacional), borda, tubo de saída
  for (const f of funis) {
    const [cx, , cz] = f.centro, nA = 84, nR = 48;
    const prof = f.prof, CF = f.centrifuga;
    const raio = CF ? (t) => f.rh + (CF.rHub - f.rh) * (1 - t) : (t) => f.rh + (f.Rr - f.rh) * Math.pow(1 - t, 2);
    const ptCone = (r, a, dy = 0) => [cx + Math.cos(a) * r, prof(r) + dy, cz + Math.sin(a) * r];
    const des = novaMalha(), col = novaMalha();
    const cima = [0, 1, 0], baixo = [0, -1, 0];
    // superfície interna (desenho com faixas em espiral) e colisão
    const gI = [], gC = [];
    for (let j = 0; j <= nR; j++) {
      const r = raio(j / nR), rowD = [], rowC = [];
      for (let a = 0; a < nA; a++) {
        const ang = (a / nA) * Math.PI * 2;
        const braco2 = Math.floor((a / nA) * 8 + 2.2 * Math.log(r) + 100) % 2;
        rowD.push(vert(des, ptCone(r, ang), braco2 ? CORES.funil : CORES.piso2));
        rowC.push(vert(col, ptCone(r, ang)));
      }
      gI.push(rowD); gC.push(rowC);
    }
    for (let j = 0; j < nR; j++) for (let a = 0; a < nA; a++) {
      const a2 = (a + 1) % nA;
      tri(des, gI[j][a], gI[j][a2], gI[j + 1][a], cima); tri(des, gI[j][a2], gI[j + 1][a2], gI[j + 1][a], cima);
      tri(col, gC[j][a], gC[j][a2], gC[j + 1][a], cima); tri(col, gC[j][a2], gC[j + 1][a2], gC[j + 1][a], cima);
    }
    // casca de baixo (na centrífuga, a bacia inteira por baixo do rotor)
    const gB = [], raioB = CF ? (t) => f.rh + (f.Rr - f.rh) * (1 - t) : raio, dB = CF ? -0.5 : -0.32;
    for (let j = 0; j <= nR; j++) { const r = raioB(j / nR), row = []; for (let a = 0; a < nA; a++) row.push(vert(des, ptCone(r, (a / nA) * Math.PI * 2, dB), CORES.casca)); gB.push(row); }
    for (let j = 0; j < nR; j++) for (let a = 0; a < nA; a++) {
      const a2 = (a + 1) % nA;
      tri(des, gB[j][a], gB[j][a2], gB[j + 1][a], baixo); tri(des, gB[j][a2], gB[j + 1][a2], gB[j + 1][a], baixo);
    }
    // borda (parede circular): face interna, topo, face externa
    const anel = (r, yy, c, m) => { const row = []; for (let a = 0; a < nA; a++) { const ang = (a / nA) * Math.PI * 2; row.push(vert(m, [cx + Math.cos(ang) * r, yy, cz + Math.sin(ang) * r], c)); } return row; };
    const faixa = (m, r1, r2, desejo) => { for (let a = 0; a < nA; a++) { const a2 = (a + 1) % nA, ang = ((a + 0.5) / nA) * Math.PI * 2; const dj = desejo(ang); tri(m, r1[a], r1[a2], r2[a], dj); tri(m, r1[a2], r2[a2], r2[a], dj); } };
    const paraDentro = (ang) => [-Math.cos(ang), 0, -Math.sin(ang)], paraFora = (ang) => [Math.cos(ang), 0, Math.sin(ang)];
    const BD = f.borda, pe = CF ? 0.55 : 0.05;
    const bIn0 = anel(f.Rr, f.yRim - pe, CORES.funil2, des), bIn1 = anel(f.Rr, f.yRim + BD, CORES.funil2, des);
    faixa(des, bIn0, bIn1, paraDentro);
    const bTop0 = anel(f.Rr, f.yRim + BD, CORES.borda, des), bTop1 = anel(f.Rr + CASCA, f.yRim + BD, CORES.borda, des);
    faixa(des, bTop0, bTop1, () => cima);
    const bOut0 = anel(f.Rr + CASCA, f.yRim + BD, CORES.casca, des), bOut1 = anel(f.Rr + CASCA, f.yRim - 0.4 - pe, CORES.casca, des);
    faixa(des, bOut0, bOut1, paraFora);
    const cIn0 = anel(f.Rr, f.yRim - 0.1 - pe, null, col), cIn1 = anel(f.Rr, f.yRim + BD, null, col);
    faixa(col, cIn0, cIn1, paraDentro);
    // aba voltada para dentro: quem sobe pela parede é devolvido para o funil (a centrífuga não tem: parede mais alta)
    if (!CF) {
    const abaC0 = anel(f.Rr, f.yRim + BD, null, col), abaC1 = anel(f.Rr - 0.75, f.yRim + BD, null, col);
    faixa(col, abaC0, abaC1, () => baixo);
    const abaD0 = anel(f.Rr, f.yRim + BD - 0.02, CORES.funil2, des), abaD1 = anel(f.Rr - 0.75, f.yRim + BD - 0.02, CORES.funil2, des);
    faixa(des, abaD0, abaD1, () => baixo);
    const abaE0 = anel(f.Rr, f.yRim + BD + 0.06, CORES.borda, des), abaE1 = anel(f.Rr - 0.75, f.yRim + BD + 0.06, CORES.borda, des);
    faixa(des, abaE0, abaE1, () => cima);
    }
    // tubo de saída sob o buraco
    const rt = f.rh + 0.1, yT0 = f.yFuro + 0.05, yT1 = f.yFuro - 1.2; // tubo curto: depois, queda livre até a calha
    const tD0 = anel(rt + 0.08, yT0, CORES.tubo, des), tD1 = anel(rt + 0.08, yT1, CORES.tubo, des);
    faixa(des, tD0, tD1, paraFora);
    const tI0 = anel(rt, yT0, CORES.casca, des), tI1 = anel(rt, yT1, CORES.casca, des);
    faixa(des, tI0, tI1, paraDentro);
    const tc0 = anel(rt, yT0 + 0.2, null, col), tc1 = anel(rt, yT1, null, col);
    faixa(col, tc0, tc1, paraDentro);
    f.desenho = des; f.colisao = col;
    if (CF) f.rotor = montarRotor(f);

  }

  // 7) obstáculos
  const idxDeS = (sx) => { let lo = 0, hi = N - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (info[m].s < sx) lo = m + 1; else hi = m; } return lo > 0 && Math.abs(info[lo - 1].s - sx) < Math.abs(info[lo].s - sx) ? lo - 1 : lo; };
  // base destra: X = lado, Y = normal, Z = −tangente
  const base = (i) => ({ C: C[i], T: Tg[i], R: R[i], N: Nn[i], off: info[i].off, w: info[i].w, q: quatDaBase(R[i], Nn[i], mul(Tg[i], -1)) });
  // peça reta de A (na parede, no ponto exato da curva) até B (para dentro): nada de vão entre a peça e a parede
  function pecaEntre(sA, ladoA, sB, ladoB, altura, espessura) {
    const iA = idxDeS(sA), iB = idxDeS(sB);
    const A = ponto(iA, ladoA, altura), Bp = ponto(iB, ladoB, altura);
    const meio = mul(add(A, Bp), 0.5), X = norm(sub(Bp, A)), iM = idxDeS((sA + sB) / 2);
    const Y = norm(sub(Nn[iM], mul(X, dot(Nn[iM], X)))), Z = cross(X, Y);
    const len = Math.hypot(Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]);
    return { pos: meio, q: quatDaBase(X, Y, Z), meio: [len / 2 + 0.1, altura, espessura] };
  }
  const pinos = [], dentes = [], helices = [], pistoes = [], rebatedores = [], defletores = [], martelos = [], estacas = [], paredes = [], cortinas = [], moinhos = [], divisorias = [], flipers = [], ilhas = [];
  let semente = 7;
  const rnd = () => { semente = (semente * 16807) % 2147483647; return (semente - 1) / 2147483646; };
  for (const sec of secoes) {
    const tr = sec.tr, L = tr.L;
    if (tr.funil) continue;
    if (tr.pinos) {
      // pinos em fileiras desencontradas cobrindo toda a largura; nas fileiras pares, "dentes" lisos nas
      // paredes jogam para o meio quem vem rente à parede. Toda folga pino–pino, pino–dente ou pino–parede
      // é maior que 1,3 m (a bolinha tem 0,9 m): ninguém passa sem bater e ninguém fica encaixado.
      const cfg = tr.pinos;
      let linha = 0;
      for (let sl = cfg.ini; sl < L * cfg.ate; sl += cfg.passoL, linha++) {
        const i = idxDeS(sec.s0 + sl), b = base(i), W2 = b.w / 2;
        const comDente = cfg.dentes && linha % 2 === 0;
        const lim = comDente ? W2 - 2.4 : W2 - 1.5;
        const desl = linha % 2 ? cfg.passoLat / 2 : 0;
        for (let k = Math.ceil((-lim - desl) / cfg.passoLat); ; k++) {
          const lx = desl + k * cfg.passoLat;
          if (lx > lim + 1e-6) break;
          pinos.push({ pos: ponto(i, lx, 0.6), raio: 0.2, meiaAltura: 0.6, q: b.q });
        }
        if (comDente) for (const lado of [-1, 1]) dentes.push({ pos: ponto(i, lado * W2, 0.6), raio: 0.7, meiaAltura: 0.6, q: b.q });
      }
    }
    if (tr.chicanes) {
      // rampas rasas presas à parede, alternando os lados: quem vem colado na parede é desviado para o meio.
      // A ponta de cima fica exatamente na parede (mesmo na curva) e a peça avança 6 m cobrindo 36% da largura.
      const cfg = tr.chicanes;
      for (let sl = cfg.ini, n = 0; sl < L - 12; sl += cfg.passo, n++) {
        if (tr.helices && tr.helices.some((u) => Math.abs(u * L - sl) < 8)) continue;
        const lado = n % 2 ? -1 : 1, W = base(idxDeS(sec.s0 + sl)).w / 2;
        const pc = pecaEntre(sec.s0 + sl, lado * (W + 0.1), sec.s0 + sl + 6, lado * (W - 0.36 * 2 * W), 0.45, 0.12);
        defletores.push({ ...pc, chicane: true });
        if (cfg.pinos && n % 2 === 1) { const iP = idxDeS(sec.s0 + sl + 10); pinos.push({ pos: ponto(iP, 0, 0.6), raio: 0.22, meiaAltura: 0.6, q: base(iP).q }); }
      }
    }
    if (tr.helices) tr.helices.forEach((u, n) => {
      const i = idxDeS(sec.s0 + u * L), b = base(i);
      helices.push({ pos: ponto(i, 0, 0.42), q: b.q, meio: [b.w / 2 * 0.55, 0.3, 0.16], vel: (n % 2 ? -1 : 1) * (1.5 + 0.2 * n), fase: n * 0.9 });
    });
    if (tr.pistoes) tr.pistoes.forEach((u, n) => {
      const i = idxDeS(sec.s0 + u * L), b = base(i);
      pistoes.push({ centro: ponto(i, 0, 0.62), R: b.R, q: b.q, meio: [0.85, 0.55, 0.42], amp: b.w / 2 - 0.95, periodo: 3.1 + n * 0.45, fase: n * 1.7 });
    });
    if (tr.rebatedores) {
      const lista = [[0.22, -2.4], [0.22, 2.4], [0.38, 0], [0.52, -2.9], [0.52, 2.9], [0.66, -1.2], [0.66, 1.8], [0.78, -2.6], [0.78, 2.6]];
      for (const [u, lx] of lista) { const i = idxDeS(sec.s0 + u * L), b = base(i); rebatedores.push({ pos: ponto(i, lx, 0.7), raio: 0.8, meiaAltura: 0.7, q: b.q }); }
      for (let n = 0; n < 10; n++) {
        const u = 0.15 + 0.63 * rnd(), i = idxDeS(sec.s0 + u * L), b = base(i);
        const lx = (rnd() * 2 - 1) * (b.w / 2 - 1.6), p = ponto(i, lx, 0.6);
        if (rebatedores.some((r) => Math.hypot(r.pos[0] - p[0], r.pos[2] - p[2]) < 2.3)) continue;
        pinos.push({ pos: p, raio: 0.2, meiaAltura: 0.6, q: b.q });
      }
    }
    if (tr.defletores) {
      // ziguezague: defletores alternando os lados, cobrindo 42% da largura ao longo de 4,5 m
      for (let sl = 9, n = 0; sl < L - 8; sl += 10, n++) {
        const lado = n % 2 ? -1 : 1, W = base(idxDeS(sec.s0 + sl)).w / 2;
        defletores.push(pecaEntre(sec.s0 + sl, lado * (W + 0.1), sec.s0 + sl + 4.5, lado * (W - 0.42 * 2 * W), 0.55, 0.15));
      }
    }
    if (tr.martelos) tr.martelos.forEach((u, n) => {
      const i = idxDeS(sec.s0 + u * L), b = base(i);
      martelos.push({ pivo: ponto(i, 0, 4.6), q: b.q, braco: 3.85, cabeca: [0.42, 0.42, 0.75], amp: 0.95, periodo: 2.7 + 0.35 * n, fase: n * 2.1, R: b.R, N: b.N, largura: b.w });
    });
    if (tr.cortinas) tr.cortinas.forEach((u) => {
      // portinholas penduradas por dobradiça (corpo dinâmico + junta): a bolinha precisa empurrar
      const i = idxDeS(sec.s0 + u * L), b = base(i);
      cortinas.push({ dobradica: ponto(i, 0, 1.6), q: b.q, meio: [b.w / 2 - 0.25, 0.72, 0.05], R: b.R, N: b.N });
    });
    if (tr.moinhos) tr.moinhos.forEach((u, n) => {
      const i = idxDeS(sec.s0 + u * L), b = base(i), lado = n % 2 ? -1 : 1;
      moinhos.push({ pos: ponto(i, lado * b.w * 0.22, 0.45), q: b.q, braco: b.w * 0.21, vel: (n % 2 ? -1 : 1) * 0.95, fase: n });
    });
    if (tr.divisoria) {
      // muro no meio: duas raias com obstáculos diferentes, que se reencontram
      const [u0, u1] = tr.divisoria, iM = idxDeS(sec.s0 + ((u0 + u1) / 2) * L), b = base(iM), len = (u1 - u0) * L;
      const iI = idxDeS(sec.s0 + u0 * L), iF2 = idxDeS(sec.s0 + u1 * L);
      divisorias.push({ pos: ponto(iM, 0, 0.7), q: b.q, meio: [0.16, 0.7, len / 2], pontas: [ponto(iI, 0, 0.7), ponto(iF2, 0, 0.7)], raioPonta: 0.3, qPonta: base(iI).q });
      [0.25, 0.4, 0.55, 0.7].forEach((u, n) => { const i = idxDeS(sec.s0 + u * L), bb = base(i); pinos.push({ pos: ponto(i, -2.5 + (n % 2 ? 0.9 : -0.9), 0.6), raio: 0.22, meiaAltura: 0.6, q: bb.q }); });
      [0.3, 0.5, 0.7].forEach((u, n) => { const i = idxDeS(sec.s0 + u * L), bb = base(i); estacas.push({ base: ponto(i, 2.5, 0), N: bb.N, q: bb.q, raio: 0.5, meiaAltura: 0.62, periodo: 1.9 + 0.3 * n, fase: n * 1.1 }); });
    }
    if (tr.ilha) {
      // ilha: bloco alto no meio, de ponta arredondada (a ponta sorteia o lado de cada bolinha)
      const { de, ate, largura } = tr.ilha, mA = 0.85, len = (ate - de) * L;
      const iM = idxDeS(sec.s0 + ((de + ate) / 2) * L), iI = idxDeS(sec.s0 + de * L), iF2 = idxDeS(sec.s0 + ate * L), b = base(iM);
      divisorias.push({ pos: ponto(iM, 0, mA), q: b.q, meio: [largura / 2, mA, len / 2], pontas: [ponto(iI, 0, mA), ponto(iF2, 0, mA)], raioPonta: largura / 2, qPonta: base(iI).q, ilha: true });
      const W = b.w / 2, faixa = (W + largura / 2) / 2; // centro de cada caminho
      ilhas.push({ s0: sec.s0 + de * L - largura / 2, s1: sec.s0 + ate * L + largura / 2, faixa });
      // caminho da esquerda: catracas (cruzes giratórias; a ponta passa a 1,25 m da parede, mais que uma
      // bolinha: ninguém fica prensado, mas quase todo mundo leva uma pá)
      [0.24, 0.42, 0.6].forEach((u, n) => { const i = idxDeS(sec.s0 + u * L); moinhos.push({ pos: ponto(i, -faixa, 0.45), q: base(i).q, braco: W - faixa - 1.25, vel: (n % 2 ? -1 : 1) * 1.25, fase: n * 0.8 }); });
      // caminho da direita: fileiras de bate-estacas desencontradas
      [0.2, 0.33, 0.46, 0.59, 0.7].forEach((u, n) => {
        const i = idxDeS(sec.s0 + u * L), bb = base(i);
        for (const dx of n % 2 ? [-1.1, 1.1] : [-1.9, 0, 1.9]) estacas.push({ base: ponto(i, faixa + dx, 0), N: bb.N, q: bb.q, raio: 0.42, meiaAltura: 0.62, periodo: 2.0 + 0.25 * n, fase: n * 1.1 + dx * 0.5 });
      });
    }
    if (tr.flipers) tr.flipers.forEach((u, n) => {
      // par de flíperes: em repouso apontam para dentro e para trás (desviam); a cada ciclo giram para a frente
      // e lançam quem estiver ao lado. O eixo fica a 1,2 m da parede: sobra uma passagem livre rente à parede
      // e outra no meio (nenhum "V" onde a bolinha fique presa)
      const i = idxDeS(sec.s0 + u * L), b = base(i), W = b.w / 2;
      for (const lado of [-1, 1]) flipers.push({ pivo: ponto(i, lado * (W - 1.2), 0.36), q: b.q, lado, meio: [1.1, 0.36, 0.16], periodo: 2.7 + 0.45 * n + (lado > 0 ? 0.35 : 0), fase: n * 1.3 + (lado > 0 ? 1.1 : 0) });
    });
    if (tr.muralhas) tr.muralhas.forEach((u, n) => {
      // muralha: estacas coladas de parede a parede; só as que estão perto do "vão" descem, e o vão corre de um
      // lado para o outro. Quem chega com o vão longe espera; quem acerta o vão passa direto.
      const i = idxDeS(sec.s0 + u * L), b = base(i), W = b.w / 2, passo = 0.8;
      const nP = Math.floor((2 * W - 0.9) / passo) + 1, x0 = -((nP - 1) * passo) / 2;
      for (let j = 0; j < nP; j++) {
        const lx = x0 + j * passo;
        estacas.push({ base: ponto(i, lx, 0), N: b.N, q: b.q, raio: 0.36, meiaAltura: 0.42, onda: { lx, A: W - 1.0, T: 3.2 + n * 0.8, fase: n * 2.1, folga: 1.0, rampa: 1.0 } });
      }
    });
    if (tr.estacas) tr.estacas.forEach((u, n) => {
      const i = idxDeS(sec.s0 + u * L), b = base(i);
      for (const lx of n % 2 ? [-1.6, 1.6] : [-2.8, 0, 2.8]) {
        estacas.push({ base: ponto(i, lx, 0), N: b.N, q: b.q, raio: 0.42, meiaAltura: 0.62, periodo: 2.2 + 0.2 * n, fase: n * 1.3 + lx * 0.4 });
      }
    });
  }
  // paredes no começo de cada trecho de calha (ninguém volta de ré)
  for (const r of runs) {
    const b = base(r.i0);
    const hp = Math.min(3, info[r.i0].parede * 0.6);
    paredes.push({ pos: add(ponto(r.i0, 0, hp / 2), mul(b.T, -0.3)), q: b.q, meio: [b.w / 2 + 0.3, hp / 2 + 0.2, 0.25] });
  }
  const secLargada = secoes[0], secChegada = secoes.find((x) => x.tr.chegada);
  const sPortao = secLargada.s0 + 7.75;
  const iP = idxDeS(sPortao), bP = base(iP);
  const portao = { pos: ponto(iP, 0, 1.0), q: bP.q, meio: [bP.w / 2, 1.0, 0.18] };
  const sChegada = secChegada.s0 + secChegada.tr.chegada * secChegada.tr.L;
  const iC = idxDeS(sChegada), bC = base(iC);
  const chegada = { s: sChegada, pos: ponto(iC, 0, 0), q: bC.q, largura: bC.w, R: bC.R, N: bC.N, T: bC.T };
  const iF = N - 1, bF = base(iF);
  const fundo = { pos: ponto(iF, 0, 1.2), q: bF.q, meio: [bF.w / 2 + 0.2, 1.6, 0.3] };

  // 8) largada: 20 raias lado a lado, todas na mesma distância do portão
  const grade = [];
  const iL = idxDeS(secLargada.s0 + 6.8), nRaias = 20, margem = 1.0;
  for (let n = 0; n < nRaias; n++) grade.push(ponto(iL, -LARG_LARGADA / 2 + margem + n * ((LARG_LARGADA - 2 * margem) / (nRaias - 1)), RAIO_BOLA + 0.02));

  // 9) progresso
  const funilDeS = (sx) => funis.find((f) => sx >= f.sIn && sx < f.sOut);
  function naCalha(p, dica) {
    let ini = 0, fim = N - 1;
    if (dica >= 0) { ini = Math.max(0, dica - 80); fim = Math.min(N - 1, dica + 140); }
    let best = -1, bd = Infinity;
    for (let i = ini; i <= fim; i += 2) { const d = sub(p, C[i]); const dd = d[0] * d[0] + d[1] * d[1] * 0.6 + d[2] * d[2]; if (dd < bd) { bd = dd; best = i; } }
    for (let i = Math.max(0, best - 2); i <= Math.min(N - 1, best + 2); i++) { const d = sub(p, C[i]); const dd = d[0] * d[0] + d[1] * d[1] * 0.6 + d[2] * d[2]; if (dd < bd) { bd = dd; best = i; } }
    const d = sub(p, C[best]);
    return { i: best, s: info[best].s + dot(d, Tg[best]), ao: dot(d, Tg[best]), lateral: dot(d, R[best]), altura: dot(d, Nn[best]) - info[best].off, largura: info[best].w, dist: Math.sqrt(bd) };
  }
  function progresso(p, dica = -1) {
    const c = naCalha(p, dica);
    // só vale a calha se a bolinha estiver SOBRE ela (não além da ponta de um trecho)
    if (Math.abs(c.ao) < 1.2 && Math.abs(c.lateral) <= c.largura / 2 + 0.8 && c.altura > -0.7 && c.altura < info[c.i].parede + 1.6) return c;
    for (const sa of saltos) {
      // em pleno voo (ou caindo) entre a borda do trampolim e a área de pouso
      const d = sub(p, sa.borda), proj = dot(d, sa.dir), lat = dot(d, sa.perp);
      if (proj > -3 && proj < 32 && Math.abs(lat) < 8 && p[1] > sa.yPouso - 1.5 && p[1] < sa.borda[1] + 10) {
        return { i: sa.iE, s: sa.sLanc + Math.max(0, proj), lateral: 0, altura: 0, largura: 16, dist: 0, salto: sa };
      }
    }
    for (const f of funis) {
      const r = Math.hypot(p[0] - f.centro[0], p[2] - f.centro[2]);
      if (r < f.Rr + 0.7 && p[1] > f.yOut - 0.6 && p[1] < f.yRim + 3) {
        let s2;
        if (p[1] >= f.yFuro - 0.4) s2 = f.sIn + 0.85 * L_FUNIL * Math.max(0, Math.min(1, (f.Rr - r) / (f.Rr - f.rh)));
        else s2 = f.sIn + L_FUNIL * (0.85 + 0.15 * Math.max(0, Math.min(1, (f.yFuro - p[1]) / (f.yFuro - f.yOut))));
        return { i: f.iE, s: s2, lateral: 0, altura: 0, largura: 2 * f.Rr, dist: 0, funil: f, r };
      }
    }
    return c; // fora de tudo: quem chama decide resgatar
  }
  // ponto seguro (para recolocar quem saiu da pista)
  function pontoSeguro(sx, lx = 0) {
    const f = funilDeS(sx);
    if (f) {
      const ang = Math.atan2(f.entrada[2] - f.centro[2], f.entrada[0] - f.centro[0]) + lx * 0.2, r = f.Rr - 1.4;
      return [f.centro[0] + Math.cos(ang) * r, f.prof(r) + RAIO_BOLA + 0.4, f.centro[2] + Math.sin(ang) * r];
    }
    const il = ilhas.find((x) => sx > x.s0 && sx < x.s1);
    if (il) lx = (lx >= 0 ? 1 : -1) * il.faixa;
    const i = idxDeS(sx); return ponto(i, lx, RAIO_BOLA + 0.4);
  }
  function quadro(sx) {
    const f = funilDeS(sx);
    if (f) return { C: [f.centro[0], f.yRim - f.D * 0.45, f.centro[2]], T: f.dir, R: f.perp, N: [0, 1, 0], off: 0, w: 2 * f.Rr, i: f.iE, funil: f };
    const i = idxDeS(sx);
    return { C: C[i], T: Tg[i], R: R[i], N: Nn[i], off: info[i].off, w: info[i].w, i };
  }

  return {
    DS, N, comprimento: info[N - 1].s, secoes: secoes.map((x) => ({ nome: x.nome, s0: x.s0, s1: x.s1, funil: !!x.funil })),
    eixo: C, tangente: Tg, lado: R, normal: Nn, info, runs,
    desenho, colisao, funis, saltos, pinos, dentes, helices, pistoes, rebatedores, defletores, martelos, estacas, paredes, cortinas, moinhos, divisorias, flipers, ilhas,
    portao, chegada, fundo, grade, sPortao, progresso, pontoSeguro, quadro, PAREDE,
  };
}
