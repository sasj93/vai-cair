/* Queda Livre — física da corrida (Rapier). Módulo puro: sem desenho, roda no Node para testes.
 *
 * - Passo fixo de 1/120 s; bolinhas com colisão contínua (CCD) para não atravessar paredes.
 * - Resistência do ar via amortecimento linear: dá velocidade terminal ~7 m/s nas descidas.
 * - Hélices, pistões, martelos e bate-estacas são corpos cinemáticos (movem-se por script e empurram as bolinhas).
 * - Funis: cone + borda + tubo como malha de colisão; o buraco do fundo só deixa passar uma bolinha por vez.
 * - Centrífuga: rotor cinemático (disco inclinado + pás) que gira rápido e de tempos em tempos quase para;
 *   só nessas paradas as bolinhas escorregam para o ralo. Reagrupa o pelotão no meio da corrida.
 * - Bolinha parada por muito tempo recebe um empurrão; bolinha que sai da pista volta ao eixo.
 */
import { RAIO_BOLA, quatMul, quatEixoY, quatEixoZ } from "./pista.js";

export const PASSO = 1 / 120;
const GRUPO_BOLA = (0x0002 << 16) | 0xffff;
const GRUPO_FANTASMA = (0x0004 << 16) | (0xffff & ~0x0002);

export function criarCorrida(RAPIER, pista, times, opts = {}) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = PASSO;
  if (world.integrationParameters) {
    try { world.integrationParameters.numSolverIterations = 6; } catch (e) { /* versões antigas */ }
  }
  let semente = (opts.semente || Date.now()) % 2147483647 || 1;
  const rnd = () => { semente = (semente * 16807) % 2147483647; return (semente - 1) / 2147483646; };
  // os primeiros números deste gerador saem enviesados quando a semente é pequena: descarta alguns
  for (let k = 0; k < 12; k++) rnd();

  // pista (superfície interna)
  const flags = RAPIER.TriMeshFlags ? RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES : undefined;
  const pistaDesc = (flags !== undefined
    ? RAPIER.ColliderDesc.trimesh(new Float32Array(pista.colisao.pos), new Uint32Array(pista.colisao.idx), flags)
    : RAPIER.ColliderDesc.trimesh(new Float32Array(pista.colisao.pos), new Uint32Array(pista.colisao.idx)))
    .setFriction(0.22).setRestitution(0.18);
  world.createCollider(pistaDesc);
  const malha = (m) => (flags !== undefined
    ? RAPIER.ColliderDesc.trimesh(new Float32Array(m.pos), new Uint32Array(m.idx), flags)
    : RAPIER.ColliderDesc.trimesh(new Float32Array(m.pos), new Uint32Array(m.idx)));
  for (const f of pista.funis) world.createCollider(malha(f.colisao).setFriction(0.18).setRestitution(0.12));

  const fixo = (desc, p, q) => world.createCollider(desc.setTranslation(p[0], p[1], p[2]).setRotation(q));
  for (const p of pista.pinos) fixo(RAPIER.ColliderDesc.cylinder(p.meiaAltura, p.raio).setRestitution(0.45).setFriction(0.15), p.pos, p.q);
  for (const r of pista.rebatedores) {
    fixo(RAPIER.ColliderDesc.cylinder(r.meiaAltura, r.raio).setRestitution(1.15).setFriction(0.05)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max), r.pos, r.q);
  }
  fixo(RAPIER.ColliderDesc.cuboid(...pista.fundo.meio).setRestitution(0.2), pista.fundo.pos, pista.fundo.q);
  for (const d of pista.dentes) fixo(RAPIER.ColliderDesc.cylinder(d.meiaAltura, d.raio).setRestitution(0.4).setFriction(0.1), d.pos, d.q);
  for (const dv of pista.divisorias) {
    fixo(RAPIER.ColliderDesc.cuboid(...dv.meio).setRestitution(0.3).setFriction(0.1), dv.pos, dv.q);
    // pontas arredondadas: ninguém se equilibra parado na ponta do muro
    for (const pt of dv.pontas) fixo(RAPIER.ColliderDesc.cylinder(dv.meio[1], dv.raioPonta).setRestitution(0.3).setFriction(0.05), pt, dv.qPonta);
  }
  for (const d of pista.defletores) fixo(RAPIER.ColliderDesc.cuboid(...d.meio).setRestitution(0.35).setFriction(0.12), d.pos, d.q);
  for (const p of pista.paredes) fixo(RAPIER.ColliderDesc.cuboid(...p.meio).setRestitution(0.2), p.pos, p.q);

  // obstáculos móveis
  const cinematico = (p, q) => world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p[0], p[1], p[2]).setRotation(q));
  const helices = pista.helices.map((h) => {
    const body = cinematico(h.pos, h.q);
    world.createCollider(RAPIER.ColliderDesc.cuboid(...h.meio).setFriction(0.3).setRestitution(0.4), body);
    return { h, body };
  });
  const pistoes = pista.pistoes.map((p) => {
    const body = cinematico(p.centro, p.q);
    world.createCollider(RAPIER.ColliderDesc.cuboid(...p.meio).setFriction(0.3).setRestitution(0.3), body);
    return { p, body };
  });
  const martelos = pista.martelos.map((m) => {
    const body = cinematico(m.pivo, m.q);
    world.createCollider(RAPIER.ColliderDesc.cuboid(...m.cabeca).setTranslation(0, -m.braco, 0).setRestitution(0.6).setFriction(0.2), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.12, m.braco / 2, 0.12).setTranslation(0, -m.braco / 2, 0), body);
    return { m, body };
  });
  const estacas = pista.estacas.map((e) => {
    const body = cinematico(e.base, e.q);
    world.createCollider(RAPIER.ColliderDesc.cylinder(e.meiaAltura, e.raio).setRestitution(0.5).setFriction(0.2), body);
    return { e, body };
  });
  const flipers = pista.flipers.map((p) => {
    const body = cinematico(p.pivo, p.q);
    world.createCollider(RAPIER.ColliderDesc.cuboid(...p.meio).setTranslation(p.meio[0], 0, 0).setRestitution(0.5).setFriction(0.2), body);
    return { p, body };
  });
  // ângulo do flíper: repouso (para dentro e para trás) → bate (para dentro e para a frente) em 0,28 s, segura 0,3 s, volta em 0,5 s
  function anguloFliper(p, t) {
    const suave = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
    const u = (((t + p.fase) % p.periodo) + p.periodo) % p.periodo;
    const k = u < 0.28 ? suave(u / 0.28) : u < 0.58 ? 1 : u < 1.08 ? 1 - suave((u - 0.58) / 0.5) : 0;
    const repouso = p.lado < 0 ? -0.52 : Math.PI + 0.52, bate = p.lado < 0 ? 0.6 : Math.PI - 0.6;
    return repouso + (bate - repouso) * k;
  }
  const moinhos = pista.moinhos.map((m) => {
    const body = cinematico(m.pos, m.q);
    world.createCollider(RAPIER.ColliderDesc.cuboid(m.braco, 0.3, 0.12).setRestitution(0.45).setFriction(0.2), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.12, 0.3, m.braco).setRestitution(0.45).setFriction(0.2), body);
    return { m, body };
  });
  // cortinas: placa leve pendurada por uma dobradiça de verdade (junta de revolução no eixo lateral)
  const cortinas = pista.cortinas.map((c) => {
    const ancora = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(c.dobradica[0], c.dobradica[1], c.dobradica[2]).setRotation(c.q));
    const centro = [c.dobradica[0] - c.N[0] * c.meio[1], c.dobradica[1] - c.N[1] * c.meio[1], c.dobradica[2] - c.N[2] * c.meio[1]];
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(centro[0], centro[1], centro[2]).setRotation(c.q)
      .setAngularDamping(1.6).setLinearDamping(0.4).setCanSleep(false));
    world.createCollider(RAPIER.ColliderDesc.cuboid(...c.meio).setDensity(0.22).setFriction(0.3).setRestitution(0.1), body);
    world.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: c.meio[1], z: 0 }, { x: 1, y: 0, z: 0 }), ancora, body, true);
    return { c, body };
  });
  const centrifugas = pista.funis.filter((f) => f.rotor).map((f) => {
    const R = f.rotor;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(R.origem[0], R.origem[1], R.origem[2]));
    world.createCollider(malha(R.colisao).setFriction(0.35).setRestitution(0.1), body);
    for (const pa of R.pas) {
      world.createCollider(RAPIER.ColliderDesc.cuboid(...pa.meio).setTranslation(pa.pos[0], pa.pos[1], pa.pos[2]).setRotation(pa.q).setFriction(0.25).setRestitution(0.25), body);
    }
    return { f, body, ang: 0, w: 0, fase: "gira", t0: null };
  });
  // Ciclo da centrífuga, contado a partir da chegada da PRIMEIRA bolinha: ela gira sozinha tPrimeira segundos
  // (quem vem atrás tem esse tempo para alcançar e entrar no mesmo lote); depois freia, fica quase parada
  // tLento segundos (o lote escorrega para o ralo, em ordem sorteada pela física) e acelera. Enquanto houver
  // bolinha dentro, repete com tRapido segundos de giro. Vazia, só gira.
  function giroCentrifuga(c, t) {
    const C = c.f.centrifuga, suave = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
    if (c.t0 == null) return [C.wRapido, "gira"];
    let u = t - c.t0;
    if (u < C.tPrimeira) return [C.wRapido, "gira"];
    u = (u - C.tPrimeira) % (C.tFreia + C.tLento + C.tAcelera + C.tRapido);
    if (u < C.tFreia) return [C.wRapido + (C.wLento - C.wRapido) * suave(u / C.tFreia), "freia"];
    if (u < C.tFreia + C.tLento) return [C.wLento, "parada"];
    if (u < C.tFreia + C.tLento + C.tAcelera) return [C.wLento + (C.wRapido - C.wLento) * suave((u - C.tFreia - C.tLento) / C.tAcelera), "acelera"];
    return [C.wRapido, "gira"];
  }
  let portao = cinematico(pista.portao.pos, pista.portao.q);
  world.createCollider(RAPIER.ColliderDesc.cuboid(...pista.portao.meio), portao);

  // bolinhas: ordem de largada sorteada
  const ordem = times.map((t, k) => k);
  for (let k = ordem.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [ordem[k], ordem[j]] = [ordem[j], ordem[k]]; }
  // raia sorteada; posição exata, sem nenhuma variação (todas à mesma distância do portão)
  const bolas = times.map((time, k) => {
    const raia = ordem.indexOf(k) % pista.grade.length;
    const g = pista.grade[raia];
    const p = [g[0], g[1], g[2]];
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p[0], p[1], p[2])
      .setCcdEnabled(true).setLinearDamping(0.05).setAngularDamping(0.04).setCanSleep(false));
    const col = world.createCollider(RAPIER.ColliderDesc.ball(RAIO_BOLA).setDensity(1.3).setFriction(0.55).setRestitution(0.34).setCollisionGroups(GRUPO_BOLA), body);
    const pr = pista.progresso(p);
    return { time, body, col, raia: raia + 1, s: pr.s, i: pr.i, maxS: pr.s, ultimoAvanco: 0, sRef: pr.s, chegou: false, tempo: null, lugar: null, empurroes: 0, resgates: 0 };
  });

  const estado = { t: 0, largou: false, tLargada: null, chegaram: 0, tPrimeiro: null, encerrada: false, eventos: [] };

  function abrirPortao() {
    if (estado.largou) return;
    estado.largou = true; estado.tLargada = estado.t;
    if (portao) { world.removeRigidBody(portao); portao = null; }
    estado.eventos.push({ tipo: "largada", t: estado.t });
  }

  function atualizarCinematicos(t) {
    for (const c of centrifugas) {
      const dentro = bolas.filter((b) => !b.chegou && b.s >= c.f.sIn - 0.5 && b.s < c.f.sOut && b.saiuDe !== c.f).length;
      if (c.t0 == null && dentro && estado.largou) c.t0 = t;
      else if (c.t0 != null && !dentro && t - c.t0 > c.f.centrifuga.tPrimeira) c.t0 = null;
      c.dentro = dentro;
      const [w, fase] = giroCentrifuga(c, t);
      if (fase !== c.fase) {
        if (fase === "freia" && dentro) estado.eventos.push({ tipo: "centrifuga", t, nome: c.f.nome, dentro });
        c.fase = fase;
      }
      c.w = w; c.ang += w * c.f.rotor.sinal * PASSO;
      c.body.setNextKinematicRotation(quatEixoY(c.ang));
    }
    for (const { h, body } of helices) body.setNextKinematicRotation(quatMul(h.q, quatEixoY(h.fase + h.vel * t)));
    for (const { m, body } of moinhos) body.setNextKinematicRotation(quatMul(m.q, quatEixoY(m.fase + m.vel * t)));
    for (const { m, body } of martelos) body.setNextKinematicRotation(quatMul(m.q, quatEixoZ(m.amp * Math.sin((2 * Math.PI * t) / m.periodo + m.fase))));
    for (const { p, body } of flipers) body.setNextKinematicRotation(quatMul(p.q, quatEixoY(anguloFliper(p, t))));
    for (const est of estacas) {
      const { e, body } = est;
      let k;
      if (e.onda) {
        // muralha: desce só perto do vão, que corre de um lado para o outro. A estaca "sente" a bolinha: com
        // bolinha em cima ou encostada ela não sobe (quem o vão alcançou sempre consegue passar) e, quando
        // sobe, sobe devagar (ninguém é catapultado)
        const o = e.onda, vao = o.A * Math.sin((2 * Math.PI * t) / o.T + o.fase);
        const alvo = Math.max(0, Math.min(1, (Math.abs(o.lx - vao) - o.folga) / o.rampa));
        const ant = est.k ?? alvo;
        k = alvo;
        if (alvo > ant) {
          const bp = body.translation(), lim = e.raio + RAIO_BOLA + 0.08;
          const ocupada = bolas.some((b) => {
            if (b.chegou) return false;
            const p = b.body.translation(), dx = p.x - bp.x, dy = p.y - bp.y, dz = p.z - bp.z;
            const ao = dx * e.N[0] + dy * e.N[1] + dz * e.N[2]; // altura ao longo da normal da pista
            const hx = dx - e.N[0] * ao, hy = dy - e.N[1] * ao, hz = dz - e.N[2] * ao;
            return Math.hypot(hx, hy, hz) < lim && ao > -e.meiaAltura - 0.2 && ao < e.meiaAltura + 1.2;
          });
          k = ocupada ? ant : Math.min(alvo, ant + 3 * PASSO);
        }
        est.k = k;
      } else {
        // sobe do chão, fica um pouco de pé e volta a se esconder
        k = Math.min(1, Math.max(0, Math.sin((2 * Math.PI * t) / e.periodo + e.fase)) * 1.6);
      }
      const alt = -e.meiaAltura - 0.05 + k * (2 * e.meiaAltura - 0.1);
      body.setNextKinematicTranslation({ x: e.base[0] + e.N[0] * alt, y: e.base[1] + e.N[1] * alt, z: e.base[2] + e.N[2] * alt });
    }
    for (const { p, body } of pistoes) {
      const d = p.amp * Math.sin((2 * Math.PI * t) / p.periodo + p.fase);
      body.setNextKinematicTranslation({ x: p.centro[0] + p.R[0] * d, y: p.centro[1] + p.R[1] * d, z: p.centro[2] + p.R[2] * d });
    }
  }

  function vigiar(b) {
    if (b.fantasmaAte && estado.t > b.fantasmaAte) { b.col.setCollisionGroups(GRUPO_BOLA); b.fantasmaAte = 0; }
    const tr = b.body.translation(), pos = [tr.x, tr.y, tr.z];
    const pr = pista.progresso(pos, b.i);
    const fora = pr.dist > pr.largura / 2 + 3.2 || pr.altura < -2.5 || Math.abs(pr.lateral) > pr.largura / 2 + 1.6;
    if (fora && b.chegou) {
      // já cruzou a linha: descansa na área de chegada
      const p = pista.pontoSeguro(pista.comprimento - 3 - rnd() * 8, (rnd() - 0.5) * 8);
      b.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, true);
      b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      return;
    }
    if (fora && !b.chegou) {
      // volta ao eixo um pouco atrás de onde estava, parada
      const sv = Math.max(pista.sPortao + 2, b.maxS - 4);
      const p = pista.pontoSeguro(sv, (rnd() - 0.5) * 1.5);
      b.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, true);
      b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      const pr2 = pista.progresso(p);
      b.i = pr2.i; b.s = pr2.s; b.resgates++; b.ultimoAvanco = estado.t; b.sRef = b.s;
      estado.eventos.push({ tipo: "resgate", t: estado.t, id: b.time.id });
      return;
    }
    b.i = pr.i; b.s = pr.s;
    // dentro do funil a superfície "segura" a bolinha (arrasto): a espiral se fecha em segundos, não em minutos
    const noFunil = !!pr.funil;
    if (noFunil !== !!b.noFunil) { b.body.setLinearDamping(noFunil ? (pr.funil.rotor ? 0.06 : 0.18) : 0.05); b.noFunil = noFunil; }
    if (pr.funil && b.body.translation().y < pr.funil.yFuro - 0.3) {
      pr.funil.ultimaPassagem = estado.t; pr.funil.acao = null;
      if (pr.funil.rotor && b.saiuDe !== pr.funil) { b.saiuDe = pr.funil; estado.eventos.push({ tipo: "escapou", t: estado.t, id: b.time.id, nome: pr.funil.nome }); }
    }
    if (b.s > b.maxS) b.maxS = b.s;
    if (!estado.largou || b.chegou) return;
    if (b.maxS > b.sRef + 0.8) { b.sRef = b.maxS; b.ultimoAvanco = estado.t; }
    else if (pr.funil) {
      // fundo giratório: bolinha parada perto do buraco (arco de bolinhas travando a passagem)
      // recebe um impulso no sentido do giro e um pouco para cima — o arco se desfaz
      const fz = pr.funil, m = b.body.mass(), tr2 = b.body.translation(), lv = b.body.linvel();
      const dx = tr2.x - fz.centro[0], dz = tr2.z - fz.centro[2], l = Math.hypot(dx, dz) || 1;
      const lento = Math.hypot(lv.x, lv.y, lv.z) < 0.7;
      if (pr.r < 2 && lento) { b.paradoFunil = (b.paradoFunil || 0) + PASSO; } else b.paradoFunil = 0;
      if (b.paradoFunil > 2.5) {
        const giro = fz.lado > 0 ? 1 : -1;
        b.body.applyImpulse({ x: (-dz / l) * giro * 2.4 * m + (dx / l) * 0.6 * m, y: 1.2 * m, z: (dx / l) * giro * 2.4 * m + (dz / l) * 0.6 * m }, true);
        b.paradoFunil = 0; b.empurroes++; b.ultimoAvanco = estado.t;
      } else if (!fz.rotor && estado.t - b.ultimoAvanco > 12 && pr.r >= 2) {
        // girando na borda há muito tempo sem descer: um toque para dentro
        b.body.applyImpulse({ x: (-dx / l) * 1.4 * m, y: 0.3 * m, z: (-dz / l) * 1.4 * m }, true);
        b.empurroes++; b.ultimoAvanco = estado.t;
      }
    }
    else if (!pr.funil && !pr.salto && estado.t - b.ultimoAvanco > 4.5) {
      // travada (pinos, pilha, buraco do funil): empurrão para a frente e para cima
      const q = pista.quadro(b.s), m = b.body.mass(), f = 2.2 + Math.min(4, b.empurroes * 0.6);
      // perto da parede, puxa para o centro; no meio, para um lado qualquer
      const perto = Math.abs(pr.lateral) > pr.largura / 2 - 1.3;
      const lat = perto ? -Math.sign(pr.lateral) * 2.2 : (rnd() - 0.5) * 2.4;
      b.body.applyImpulse({
        x: (q.T[0] * f + q.N[0] * 2.4 + q.R[0] * lat) * m,
        y: (q.T[1] * f + q.N[1] * 2.4 + q.R[1] * lat) * m,
        z: (q.T[2] * f + q.N[2] * 2.4 + q.R[2] * lat) * m,
      }, true);
      b.empurroes++; b.ultimoAvanco = estado.t;
    }
    if (!b.chegou && b.s >= pista.chegada.s) {
      b.chegou = true; b.tempo = estado.t - estado.tLargada; b.lugar = ++estado.chegaram;
      if (estado.tPrimeiro == null) estado.tPrimeiro = estado.t;
      estado.eventos.push({ tipo: "chegada", t: estado.t, id: b.time.id, lugar: b.lugar, tempo: b.tempo });
    }
  }

  // funil vibratório: se 2+ bolinhas se acumulam perto do buraco e nenhuma passa por 1,5 s, todas recebem
  // juntas um pulso (giro + um pouco para fora e para cima): o arco de bolinhas se desfaz de uma vez
  let proximoPulso = 0;
  function vibrarFunis() {
    // máquina de estados por funil: nada passa por 1,5 s → pulso coletivo; nada passa 1,5 s depois →
    // a bolinha mais baixa fica "fantasma" para as outras por 0,9 s (continua batendo no funil) e cai sozinha.
    // Qualquer passagem pelo buraco zera tudo.
    for (const fz of pista.funis) {
      const perto = [];
      for (const b of bolas) {
        if (b.chegou) continue;
        const t = b.body.translation(), r = Math.hypot(t.x - fz.centro[0], t.z - fz.centro[2]);
        if (r < 2.0 && t.y > fz.yFuro - 0.2 && t.y < fz.yFuro + 2.8) perto.push({ b, t, r });
      }
      if (perto.length < 2) { fz.acao = null; fz.juntasDesde = null; continue; }
      if (fz.ultimaPassagem == null) fz.ultimaPassagem = estado.t;
      if (fz.juntasDesde == null) fz.juntasDesde = estado.t;
      const desde = estado.t - Math.max(fz.ultimaPassagem, fz.tAcao || 0, fz.juntasDesde);
      if (!fz.acao && desde >= 1.5) {
        const giro = fz.lado > 0 ? 1 : -1;
        for (const { b, t, r } of perto) {
          const m = b.body.mass(), dx = (t.x - fz.centro[0]) / (r || 1), dz = (t.z - fz.centro[2]) / (r || 1);
          const baixo = t.y < fz.yFuro + 1.0; // as de baixo (encaixadas) sobem mais
          b.body.applyImpulse({ x: (-dz * giro * 1.9 + dx * 0.5 + (rnd() - 0.5) * 0.6) * m, y: ((baixo ? 1.8 : 0.9) + rnd() * 0.6) * m, z: (dx * giro * 1.9 + dz * 0.5 + (rnd() - 0.5) * 0.6) * m }, true);
        }
        fz.acao = "pulso"; fz.tAcao = estado.t;
      } else if (fz.acao === "pulso" && desde >= 1.5) {
        const baixa = perto.reduce((x, c) => (c.t.y < x.t.y ? c : x));
        baixa.b.col.setCollisionGroups(GRUPO_FANTASMA);
        baixa.b.fantasmaAte = estado.t + 0.9;
        const dx = fz.centro[0] - baixa.t.x, dz = fz.centro[2] - baixa.t.z;
        baixa.b.body.setLinvel({ x: dx * 1.2, y: -1.0, z: dz * 1.2 }, true);
        fz.acao = "fantasma"; fz.tAcao = estado.t;
      } else if (fz.acao === "fantasma" && desde >= 1.2) {
        fz.acao = null;
      }
    }
  }

  // avança um passo fixo de física
  function passo() {
    atualizarCinematicos(estado.t + PASSO);
    world.step();
    estado.t += PASSO;
    for (const b of bolas) vigiar(b);
    if (estado.t >= proximoPulso) { vibrarFunis(); proximoPulso = estado.t + 0.5; }
    if (!estado.encerrada && estado.largou) {
      const todos = estado.chegaram === bolas.length;
      const limite = estado.tPrimeiro != null && estado.t - estado.tPrimeiro > 150;
      if (todos || limite) { estado.encerrada = true; estado.eventos.push({ tipo: "fim", t: estado.t }); }
    }
  }

  // classificação ao vivo: quem chegou pela ordem de chegada; os demais pela distância percorrida
  function classificacao() {
    if (!estado.largou) return bolas.slice().sort((a, b) => a.raia - b.raia);
    return bolas.slice().sort((a, b) => {
      if (a.chegou && b.chegou) return a.lugar - b.lugar;
      if (a.chegou) return -1;
      if (b.chegou) return 1;
      return b.s - a.s;
    });
  }

  return { world, bolas, estado, passo, abrirPortao, classificacao, helices, pistoes, martelos, estacas, moinhos, cortinas, centrifugas, flipers, PASSO, get portaoAberto() { return !portao; } };
}
