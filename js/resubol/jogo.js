// Resubol — desenho (three.js), fluxo das partidas e painel. A física mora em fisica.js.
import * as THREE from "../../vendor/three/three.module.js";
import { criarPartida, CAMPO } from "./fisica.js?v=20261127r";

const $ = (id) => document.getElementById(id);
const TOQUE = matchMedia("(pointer: coarse)").matches;
const reduzMovimento = matchMedia("(prefers-reduced-motion: reduce)").matches;
const COR = { plate: 0xf4f4ee, ink: 0x0a1f17, board: 0x0e3b2c, crown: 0x0a1f17, lamp: 0xffb300, z4: 0xc8321e, verde: 0x1c5a44 };
const X = CAMPO.L / 2, Y = CAMPO.C / 2;

// ---------- dados: times e jogos que faltam (retrato do site, atualizado pela ESPN quando der) ----------
const store = window.VCData.fromSnapshot(window.VC_SNAPSHOT);
const TIMES = store.teams.slice().sort((a, b) => a.short.localeCompare(b.short, "pt-BR"));
const porId = Object.fromEntries(store.teams.map((t) => [t.id, t]));
const escudo = (id) => `img/escudos/${id}.png`;
const CHAVE = "vc-resubol";
let salvo = (() => { try { return JSON.parse(localStorage.getItem(CHAVE) || "null") || {}; } catch (e) { return {}; } })();
salvo.res = salvo.res || {};
const guardar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(salvo)); } catch (e) { /* ok */ } };
function jogosQueFaltam(id) {
  return Object.values(store.matches).filter((m) => (m.state === "pre" || salvo.res[m.id]) && m.state !== "in" && (m.h === id || m.a === id) && !(m.state === "post" && !salvo.res[m.id]))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

// ---------- three.js: cena ----------
const canvas = $("palco"), palco = canvas.parentElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(TOQUE ? 1.5 : 2, devicePixelRatio));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(COR.crown);
const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
scene.add(new THREE.HemisphereLight(0xffffff, 0x203a2e, 1.6));
const sol = new THREE.DirectionalLight(0xfff4e0, 2.2);
sol.position.set(-14, 40, 10); sol.castShadow = true;
sol.shadow.mapSize.set(TOQUE ? 1024 : 2048, TOQUE ? 1024 : 2048);
Object.assign(sol.shadow.camera, { left: -16, right: 16, top: 20, bottom: -20, near: 5, far: 90 });
scene.add(sol);

// campo do 2D (x, y) para o 3D (x, altura, -y): o gol do adversário fica no alto da tela
const V3 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

function redimensionar() {
  const w = palco.clientWidth, h = palco.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  // enquadra o campo inteiro (com gols e canhões), visto de cima com uma leve inclinação: o seu gol fica mais perto
  const meiaV = (camera.fov * Math.PI) / 360, meiaH = Math.atan(Math.tan(meiaV) * camera.aspect);
  const altura = Math.max((Y + 2.3) / Math.tan(meiaV), (X + 1.6) / Math.tan(meiaH)) * 1.02;
  const incl = 0.16;
  camera.position.set(0, altura * Math.cos(incl), altura * Math.sin(incl));
  camera.lookAt(0, 0, 0.6);
  camera.updateProjectionMatrix();
}
new ResizeObserver(redimensionar).observe(palco);

// ---------- texturas ----------
function texturaGrama() {
  const k = 32, c = document.createElement("canvas"); c.width = CAMPO.L * k; c.height = CAMPO.C * k;
  const g = c.getContext("2d");
  const faixas = 10;
  for (let i = 0; i < faixas; i++) { g.fillStyle = i % 2 ? "#2c7d4f" : "#33895a"; g.fillRect(0, (i * c.height) / faixas, c.width, c.height / faixas + 1); }
  g.strokeStyle = "rgba(244,244,238,.85)"; g.lineWidth = 0.12 * k;
  const ch = CAMPO.chanfro * k, W = c.width, H = c.height;
  g.beginPath(); g.moveTo(ch, 0.06 * k); g.lineTo(W - ch, 0.06 * k); g.stroke();
  g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
  g.beginPath(); g.arc(W / 2, H / 2, 3 * k, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "rgba(244,244,238,.9)"; g.beginPath(); g.arc(W / 2, H / 2, 0.22 * k, 0, Math.PI * 2); g.fill();
  for (const sy of [1, -1]) {
    const y0 = sy > 0 ? 0 : H, d = sy;
    // grande área 10 × 4,6 e pequena área 6 × 2,6 (larga o bastante para o escudo pintado dentro)
    g.strokeRect(W / 2 - 5 * k, sy > 0 ? y0 : y0 - 4.6 * k, 10 * k, 4.6 * k);
    g.strokeRect(W / 2 - 3 * k, sy > 0 ? y0 : y0 - 2.6 * k, 6 * k, 2.6 * k);
    g.beginPath(); g.arc(W / 2, y0 + d * 4.6 * k, 1.6 * k, sy > 0 ? 0 : Math.PI, sy > 0 ? Math.PI : Math.PI * 2); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function texturaBola() {
  // branca com 12 manchas escuras nos vértices de um icosaedro (a bola clássica, vista de longe)
  const W = 512, H = 256, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), img = g.createImageData(W, H);
  const p = (1 + Math.sqrt(5)) / 2, vs = [[0, 1, p], [0, -1, p], [0, 1, -p], [0, -1, -p], [1, p, 0], [-1, p, 0], [1, -p, 0], [-1, -p, 0], [p, 0, 1], [-p, 0, 1], [p, 0, -1], [-p, 0, -1]]
    .map(([a, b, cc]) => { const l = Math.hypot(a, b, cc); return [a / l, b / l, cc / l]; });
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const lon = (i / W) * Math.PI * 2, lat = (j / H) * Math.PI;
    const d = [Math.sin(lat) * Math.cos(lon), Math.cos(lat), Math.sin(lat) * Math.sin(lon)];
    let m = 0; for (const v of vs) m = Math.max(m, d[0] * v[0] + d[1] * v[1] + d[2] * v[2]);
    const escuro = m > 0.955, k = (j * W + i) * 4;
    img.data[k] = escuro ? 18 : 246; img.data[k + 1] = escuro ? 34 : 246; img.data[k + 2] = escuro ? 27 : 240; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function texturaRede() {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"); g.strokeStyle = "rgba(244,244,238,.9)"; g.lineWidth = 3;
  for (let k = 0; k <= 64; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 64); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(64, k); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const carregador = new THREE.TextureLoader();
const texEscudo = {};
function texDoEscudo(id) {
  if (!texEscudo[id]) { texEscudo[id] = carregador.load(escudo(id)); texEscudo[id].colorSpace = THREE.SRGBColorSpace; texEscudo[id].anisotropy = 4; }
  return texEscudo[id];
}

// ---------- montagem: entorno, grama, paredes, traves, redes, canhões, bola ----------
const entorno = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x0c2a20, roughness: 0.95 }));
entorno.rotation.x = -Math.PI / 2; entorno.position.y = -0.02; entorno.receiveShadow = true; scene.add(entorno);
const grama = new THREE.Mesh(new THREE.PlaneGeometry(CAMPO.L, CAMPO.C), new THREE.MeshStandardMaterial({ map: texturaGrama(), roughness: 0.9 }));
grama.rotation.x = -Math.PI / 2; grama.receiveShadow = true; scene.add(grama);

// paredes: um bloco por segmento (instanciado); topo creme, faces verdes
const ALT = 1.05, ESP = 0.42;
let partida = criarPartida({ ociosa: true });
const nSeg = partida.paredes.reduce((a, w) => a + w.pts.length - 1, 0);
const geoBloco = new THREE.BoxGeometry(1, 1, 1);
const matLado = new THREE.MeshStandardMaterial({ color: COR.verde, roughness: 0.6 }), matTopo = new THREE.MeshStandardMaterial({ color: COR.plate, roughness: 0.5 });
const blocos = new THREE.InstancedMesh(geoBloco, [matLado, matLado, matTopo, matLado, matLado, matLado], nSeg);
blocos.castShadow = true; blocos.receiveShadow = true; scene.add(blocos);
const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), eixoY = new THREE.Vector3(0, 1, 0), vPos = new THREE.Vector3(), vEsc = new THREE.Vector3();
function desenharParedes() {
  const est = partida.estado; let k = 0;
  for (const w of partida.paredes) {
    const furo = w.nome === "baixo" || w.nome === "cima";
    for (let i = 0; i < w.pts.length - 1; i++, k++) {
      const p = w.pts[i], q = w.pts[i + 1];
      if (furo && Math.abs((p.x + q.x) / 2) < est.larguraGol / 2) { blocos.setMatrixAt(k, m4.makeScale(0, 0, 0)); continue; }
      const [ax, ay] = partida.posicao(w, p), [bx, by] = partida.posicao(w, q);
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
      // a face de dentro fica sobre a linha da parede; o bloco cresce para fora
      const mx = (ax + bx) / 2 - w.n[0] * ESP / 2, my = (ay + by) / 2 - w.n[1] * ESP / 2;
      qq.setFromAxisAngle(eixoY, Math.atan2(dy, dx));
      blocos.setMatrixAt(k, m4.compose(vPos.set(mx, ALT / 2, -my), qq, vEsc.set(len + 0.14, ALT, ESP)));
    }
  }
  blocos.instanceMatrix.needsUpdate = true;
}

// traves (4) e redes (2): a largura do gol pode crescer (0 a 0 no fim, gol de ouro)
const matTrave = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.1, emissive: 0x000000 });
const traves = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(CAMPO.trave, CAMPO.trave, 1.5, 18), matTrave.clone()); m.castShadow = true; scene.add(m); return m; });
const texRede = texturaRede();
function montarGol(sinal) {
  const g = new THREE.Group();
  const fundoMat = new THREE.MeshStandardMaterial({ color: COR.board, roughness: 0.9 });
  const fundo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.8), fundoMat); fundo.rotation.x = -Math.PI / 2; fundo.position.set(0, 0.01, -sinal * 0.9); fundo.receiveShadow = true;
  const redeMat = new THREE.MeshStandardMaterial({ map: texRede, transparent: true, color: 0xffffff, side: THREE.DoubleSide, roughness: 0.8, depthWrite: false });
  const costas = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.3), redeMat); costas.position.set(0, 0.65, -sinal * 1.8);
  const lados = [-1, 1].map((l) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.3), redeMat); m.rotation.y = Math.PI / 2; m.position.set(l * 0.5, 0.65, -sinal * 0.9); return m; });
  const teto = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.8), redeMat); teto.rotation.x = -Math.PI / 2; teto.position.set(0, 1.3, -sinal * 0.9);
  const moldura = new THREE.Mesh(new THREE.BoxGeometry(1, 0.16, 0.16), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x000000 })); moldura.position.set(0, 1.42, 0);
  g.add(fundo, costas, ...lados, teto, moldura);
  // escudo do dono do gol pintado na grama da pequena área (recebe a sombra da bola)
  const placa = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.92, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }));
  placa.rotation.x = -Math.PI / 2; placa.position.set(0, 0.015, sinal * 1.3); placa.receiveShadow = true; placa.visible = false;
  g.add(placa);
  g.position.set(0, 0, -sinal * Y);
  scene.add(g);
  return { g, fundo, fundoMat, redeMat, moldura, placa, sinal, lados, costas, teto };
}
const golCima = montarGol(1), golBaixo = montarGol(-1);
function desenharGols(t) {
  const lg = partida.estado.larguraGol;
  for (const gl of [golCima, golBaixo]) {
    gl.fundo.scale.x = gl.costas.scale.x = gl.teto.scale.x = gl.moldura.scale.x = lg + 0.4;
    gl.lados[0].position.x = -(lg / 2 + 0.2); gl.lados[1].position.x = lg / 2 + 0.2;
    // rede balança depois do gol
    const b = gl.balanco ? Math.max(0, 1 - (t - gl.balanco) / 1.2) : 0;
    gl.costas.position.z = -gl.sinal * (1.8 + 0.35 * b * Math.sin((t - gl.balanco) * 18));
    gl.moldura.material.emissive.setHex(b > 0 ? COR.lamp : 0x000000); gl.moldura.material.emissiveIntensity = b;
  }
  const g2 = lg / 2;
  [[-g2, Y], [g2, Y], [-g2, -Y], [g2, -Y]].forEach(([x, y], k) => traves[k].position.copy(V3(x, y, 0.75)));
}
function pintarGol(gl, time) {
  const cor = new THREE.Color(time.color || "#0E3B2C");
  gl.fundoMat.color.copy(cor).multiplyScalar(0.55);
  gl.placa.material.map = texDoEscudo(time.id); gl.placa.material.needsUpdate = true; gl.placa.visible = true;
}

// arquibancadas nas laterais: torcedores (cubinhos) nas cores dos times — a metade de baixo é da sua torcida,
// a de cima, do adversário. Quando sai gol, a torcida de quem marcou pula.
const torcida = (() => {
  const lugares = [];
  for (const lado of [-1, 1]) for (let r = 0; r < 8; r++) for (let y = -Y + 0.9; y <= Y - 0.9; y += 0.64) {
    lugares.push({ x: lado * (X + 2.0 + r * 0.72), y: y + (r % 2) * 0.32, h: 0.32 + r * 0.34, r });
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.48, 0.5, 0.48), new THREE.MeshStandardMaterial({ roughness: 0.8 }), lugares.length);
  mesh.castShadow = true; scene.add(mesh);
  // degraus de concreto embaixo
  const matDegrau = new THREE.MeshStandardMaterial({ color: 0x163b2e, roughness: 0.95 });
  for (const lado of [-1, 1]) for (let r = 0; r < 8; r++) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.32 + r * 0.34, CAMPO.C - 0.6), matDegrau);
    d.position.set(lado * (X + 2.0 + r * 0.72), (0.32 + r * 0.34) / 2 - 0.25, 0); d.receiveShadow = true; scene.add(d);
  }
  const cor = new THREE.Color(), pulo = { nos: -9, eles: -9 };
  const sorteio = lugares.map(() => Math.random());
  function pintar(meu, adv) {
    lugares.forEach((l, k) => {
      const time = l.y < 0 ? meu : adv, z = sorteio[k];
      if (!time) cor.setHex(z < 0.5 ? 0x2a5446 : 0x3d6a5a);
      else cor.set(z < 0.5 ? time.color : z < 0.8 ? time.alt || time.color : "#F4F4EE");
      if (z > 0.93) cor.multiplyScalar(0.6); // cadeira vazia aqui e ali
      mesh.setColorAt(k, cor);
    });
    mesh.instanceColor.needsUpdate = true;
  }
  function desenhar(t) {
    lugares.forEach((l, k) => {
      const quem = l.y < 0 ? "nos" : "eles", dt = t - pulo[quem];
      const salto = dt >= 0 && dt < 2.4 ? Math.abs(Math.sin(dt * 9 + sorteio[k] * 3)) * 0.45 * (1 - dt / 2.4) : 0;
      mesh.setMatrixAt(k, m4.compose(vPos.set(l.x, l.h + 0.25 + salto, -l.y), qq.identity(), vEsc.set(1, 1, 1)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  pintar(null, null);
  return { pintar, desenhar, pulo };
})();

// canhões no meio das laterais (a bola entra por eles)
const canhoes = [-1, 1].map((lado) => {
  const g = new THREE.Group();
  const tubo = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 1.6, 24), new THREE.MeshStandardMaterial({ color: COR.ink, roughness: 0.35, metalness: 0.5 }));
  tubo.rotation.z = Math.PI / 2; tubo.castShadow = true;
  const boca = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 10, 28), new THREE.MeshStandardMaterial({ color: COR.lamp, emissive: COR.lamp, emissiveIntensity: 0.2 }));
  boca.rotation.y = Math.PI / 2; boca.position.x = -lado * 0.8;
  g.add(tubo, boca); g.position.copy(V3(lado * (X + 0.6), 0, 0.75));
  scene.add(g); return { g, boca, disparo: -9 };
});

// bola e rastro
const bolaMesh = new THREE.Mesh(new THREE.SphereGeometry(CAMPO.raio, 36, 24), new THREE.MeshStandardMaterial({ map: texturaBola(), roughness: 0.38 }));
bolaMesh.castShadow = true; bolaMesh.visible = false; scene.add(bolaMesh);
const N_RASTRO = 18, rastro = new THREE.InstancedMesh(new THREE.SphereGeometry(CAMPO.raio, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff3cf, transparent: true, opacity: 0.22, depthWrite: false }), N_RASTRO);
scene.add(rastro);
const trilha = [];
const vEixo = new THREE.Vector3(), qRola = new THREE.Quaternion();
function desenharBola(dt) {
  const b = partida.bola;
  bolaMesh.visible = b.ativa;
  if (!b.ativa) { trilha.length = 0; rastro.count = 0; return; }
  bolaMesh.position.copy(V3(b.x, b.y, CAMPO.raio));
  // rola de verdade: eixo perpendicular à velocidade, no plano do campo
  const vz = -b.vy, v = Math.hypot(b.vx, vz);
  if (v > 0.01) { vEixo.set(vz / v, 0, -b.vx / v); qRola.setFromAxisAngle(vEixo, (v * dt) / CAMPO.raio); bolaMesh.quaternion.premultiply(qRola); }
  trilha.unshift(bolaMesh.position.clone()); if (trilha.length > N_RASTRO) trilha.pop();
  rastro.count = reduzMovimento ? 0 : trilha.length;
  trilha.forEach((p, k) => { const s = 1 - k / N_RASTRO; rastro.setMatrixAt(k, m4.compose(p, qq.identity(), vEsc.set(s * 0.85, s * 0.85, s * 0.85))); });
  rastro.instanceMatrix.needsUpdate = true;
}

// ---------- partida em andamento ----------
let atual = null; // { tipo: "oficial"|"amistoso", jogo, adv, partida }
let velocidade = 1, lidos = 0, ultimoAviso = 0;
const avisoEl = $("aviso");
function aviso(txt, gol = false) {
  avisoEl.innerHTML = `<b>${txt}</b>`;
  avisoEl.classList.toggle("gol", gol);
  avisoEl.classList.remove("in"); void avisoEl.offsetWidth; avisoEl.classList.add("in");
}
function placar() {
  const e = partida.estado;
  $("gols-nos").textContent = atual ? e.nos : 0; $("gols-eles").textContent = atual ? e.eles : 0;
  const rel = $("relogio");
  if (!atual) { rel.textContent = "0:30"; rel.className = "relogio"; return; }
  if (e.ouro) { const s = Math.floor(e.t - CAMPO.tempo); rel.textContent = "+0:" + String(s).padStart(2, "0"); rel.className = "relogio ouro"; }
  else { const s = Math.max(0, Math.ceil(CAMPO.tempo - e.t)); rel.textContent = "0:" + String(s).padStart(2, "0"); rel.className = "relogio" + (e.fase === "fim" ? "" : " ao-vivo"); }
}
function lados() {
  const meu = porId[salvo.time], adv = atual ? atual.adv : null;
  $("sigla-nos").textContent = meu ? meu.abbr : "—";
  $("escudo-nos").src = meu ? escudo(meu.id) : ""; if (!meu) $("escudo-nos").removeAttribute("src");
  $("sigla-eles").textContent = adv ? adv.abbr : "—";
  if (adv) $("escudo-eles").src = escudo(adv.id); else $("escudo-eles").removeAttribute("src");
}

function comecar(tipo, adv, jogo = null) {
  partida = criarPartida({});
  atual = { tipo, adv, jogo };
  lidos = 0;
  pintarGol(golBaixo, porId[salvo.time]); pintarGol(golCima, adv);
  golCima.balanco = golBaixo.balanco = 0;
  torcida.pintar(porId[salvo.time], adv);
  lados(); placar();
  aviso(tipo === "oficial" ? `${porId[salvo.time].short} × ${adv.short}` : `Amistoso contra o ${adv.short}`);
  $("jogar").disabled = true;
  renderPainel();
}
function lerEventos(t) {
  const ev = partida.estado.eventos;
  for (; lidos < ev.length; lidos++) {
    const e = ev[lidos], meu = porId[salvo.time];
    if (e.tipo === "saida") { const c = canhoes[e.lado > 0 ? 1 : 0]; c.disparo = t; }
    else if (e.tipo === "gol") {
      const quem = e.quem === "nos" ? meu : atual.adv;
      aviso(`Gol ${artigo(quem)} ${quem.short}!`, true);
      (e.quem === "nos" ? golCima : golBaixo).balanco = t;
      if (!reduzMovimento) torcida.pulo[e.quem] = t;
      const g = document.querySelector(".gols"); g.classList.remove("pulsa"); void g.offsetWidth; g.classList.add("pulsa");
      ultimoAviso = t;
    } else if (e.tipo === "trave" && t - ultimoAviso > 1.2) { aviso(e.gol === "nos" ? "Na trave do adversário!" : "Na sua trave!"); ultimoAviso = t; }
    else if (e.tipo === "ouro") { aviso("Empate: gol de ouro decide"); ultimoAviso = t; }
    else if (e.tipo === "fim") terminar(e);
  }
}
// "do Palmeiras", "da Chapecoense"... (times cujo nome é feminino)
const FEM = new Set(["Chapecoense", "Portuguesa", "Ponte Preta", "Ferroviária"]);
const artigo = (t) => (FEM.has(t.short) ? "da" : "do");
function terminar(e) {
  const meu = porId[salvo.time], ganhou = e.nos > e.eles;
  aviso(`Fim: ${ganhou ? meu.short : atual.adv.short} vence${e.ouro ? " no gol de ouro" : ""}`, ganhou);
  if (atual.tipo === "oficial") { salvo.res[atual.jogo.id] = { nos: e.nos, eles: e.eles, ouro: e.ouro }; guardar(); }
  atual.terminado = true;
  $("jogar").disabled = false;
  renderPainel();
}

// ---------- painel ----------
const painel = $("painel");
const dataCurta = (iso) => { const d = new Date(iso); return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); };
function proximoJogo() { return salvo.time ? jogosQueFaltam(salvo.time).find((m) => !salvo.res[m.id]) : null; }
function linkSimulador() {
  const partes = Object.entries(salvo.res).filter(([id]) => store.matches[id] && store.matches[id].state === "pre").map(([id, r]) => {
    const m = store.matches[id], casa = m.h === salvo.time;
    return `${id}:${casa ? r.nos : r.eles}-${casa ? r.eles : r.nos}`;
  });
  return partes.length ? "index.html#/simulador?p=" + encodeURIComponent(partes.join(",")) : null;
}
function renderPainel() {
  const meu = porId[salvo.time];
  if (!meu) {
    painel.innerHTML = `<h2>Escolha seu time</h2><p class="sub">Seu gol é o de baixo. O Resubol decide os jogos que faltam para ele no Brasileirão.</p>
      <div class="grade-times">${TIMES.map((t) => `<button data-time="${t.id}" aria-label="${t.short}"><img src="${escudo(t.id)}" alt="">${t.abbr}</button>`).join("")}</div>`;
    $("jogar").disabled = true; $("jogar").textContent = "Jogar";
    return;
  }
  const jogos = jogosQueFaltam(meu.id), prox = proximoJogo(), jogando = atual && !atual.terminado;
  let pts = 0, feitos = 0;
  const linhas = jogos.map((m) => {
    const r = salvo.res[m.id], casa = m.h === meu.id, adv = porId[casa ? m.a : m.h];
    if (r) { feitos++; if (r.nos > r.eles) pts += 3; }
    const hs = r ? (casa ? r.nos : r.eles) : null, as = r ? (casa ? r.eles : r.nos) : null;
    const eAtual = jogando && atual.jogo && atual.jogo.id === m.id;
    const res = eAtual ? `<span class="res pend">agora</span>` : r ? `<span class="res ${r.nos > r.eles ? "v" : "d"}">${hs}–${as}${r.ouro ? "*" : ""}</span>` : `<span class="res pend">a jogar</span>`;
    return `<li class="${eAtual ? "atual" : ""}"><span class="data">${dataCurta(m.date)}<br>${casa ? "em casa" : "fora"}</span>
      <span class="confronto"><img src="${escudo(m.h)}" alt=""><span>${porId[m.h].abbr} × ${porId[m.a].abbr}</span><img src="${escudo(m.a)}" alt=""></span>${res}</li>`;
  }).join("");
  const link = linkSimulador();
  const resumo = jogos.length && feitos === jogos.length
    ? `<div class="resumo"><b>+${pts} ${pts === 1 ? "ponto" : "pontos"} em ${feitos} ${feitos === 1 ? "jogo" : "jogos"}</b><p>Leve esses placares para o simulador e veja o que muda na briga contra a queda.</p>${link ? `<a class="btn" href="${link}">Ver no simulador</a>` : ""}</div>`
    : feitos && link ? `<p class="nota"><a href="${link}">Ver no simulador o que muda com ${feitos === 1 ? "esse placar" : "esses placares"}</a></p>` : "";
  painel.innerHTML = `
    <div class="meu"><img src="${escudo(meu.id)}" alt=""><div><div class="nome">${meu.short}</div><div class="pos">${jogos.length ? `${jogos.length} ${jogos.length === 1 ? "jogo falta" : "jogos faltam"} no Brasileirão` : "Já jogou todas as rodadas"}</div></div>
      <button class="trocar" data-acao="trocar"${jogando ? " disabled" : ""}>Trocar</button></div>
    ${jogos.length ? `<h3>Jogos que faltam</h3><ul class="jogos">${linhas}</ul>${resumo}` : ""}
    <h3>Amistoso</h3>
    <div class="amistoso"><select id="adv" aria-label="Adversário do amistoso">${TIMES.filter((t) => t.id !== meu.id).map((t) => `<option value="${t.id}">${t.short}</option>`).join("")}</select>
      <button class="btn" data-acao="amistoso"${jogando ? " disabled" : ""}>Jogar</button></div>
    <p class="nota">* decidido no gol de ouro. Amistoso não conta para a tabela.</p>
    <div class="jogar-movel"><button class="btn" data-acao="jogar"${jogando ? " disabled" : ""}>${prox ? "Jogar " + porId[prox.h === meu.id ? prox.a : prox.h].abbr : "Jogar amistoso"}</button></div>`;
  if (salvo.adv && $("adv")) $("adv").value = salvo.adv;
  const bj = $("jogar");
  bj.disabled = jogando;
  bj.textContent = prox ? (feitos ? "Próximo jogo" : "Jogar") + " · " + porId[prox.h === meu.id ? prox.a : prox.h].abbr : "Jogar amistoso";
}
function jogarProximo() {
  if (!salvo.time || (atual && !atual.terminado)) return;
  const prox = proximoJogo();
  if (prox) comecar("oficial", porId[prox.h === salvo.time ? prox.a : prox.h], prox);
  else jogarAmistoso();
}
function jogarAmistoso() {
  if (!salvo.time || (atual && !atual.terminado)) return;
  const sel = $("adv"), id = sel ? sel.value : TIMES.find((t) => t.id !== salvo.time).id;
  salvo.adv = id; guardar();
  comecar("amistoso", porId[id]);
}
painel.addEventListener("click", (ev) => {
  const bt = ev.target.closest("button"); if (!bt) return;
  if (bt.dataset.time) {
    if (salvo.time !== bt.dataset.time) salvo.res = {};
    salvo.time = bt.dataset.time; guardar();
    atual = null; partida = criarPartida({ ociosa: true });
    pintarGol(golBaixo, porId[salvo.time]); golCima.placa.visible = false; torcida.pintar(porId[salvo.time], null);
    lados(); placar(); aviso(`${porId[salvo.time].short}: seu gol é o de baixo`);
    renderPainel(); return;
  }
  if (bt.dataset.acao === "trocar") { salvo.time = null; guardar(); atual = null; partida = criarPartida({ ociosa: true }); golBaixo.placa.visible = golCima.placa.visible = false; lados(); placar(); aviso("Escolha seu time"); renderPainel(); }
  else if (bt.dataset.acao === "amistoso") jogarAmistoso();
  else if (bt.dataset.acao === "jogar") jogarProximo();
});
$("jogar").addEventListener("click", jogarProximo);
document.querySelectorAll("[data-vel]").forEach((b) => b.addEventListener("click", () => {
  velocidade = Number(b.dataset.vel);
  document.querySelectorAll("[data-vel]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
}));

// ---------- laço ----------
let ultimo = performance.now(), relogio = 0;
function quadro(agora) {
  const dt = Math.min(0.05, (agora - ultimo) / 1000); ultimo = agora;
  relogio += dt;
  partida.avancar(dt * (atual && !atual.terminado ? velocidade : 1));
  if (atual) { lerEventos(relogio); placar(); }
  desenharParedes(); desenharGols(relogio); desenharBola(dt * (atual && !atual.terminado ? velocidade : 1)); torcida.desenhar(relogio);
  for (const c of canhoes) { const k = Math.max(0, 1 - (relogio - c.disparo) / 0.5); c.boca.material.emissiveIntensity = 0.2 + 2.2 * k; c.g.scale.setScalar(1 + 0.12 * k); }
  renderer.render(scene, camera);
  requestAnimationFrame(quadro);
}

// ---------- partida ----------
redimensionar();
if (salvo.time && !porId[salvo.time]) salvo.time = null;
if (salvo.time) { pintarGol(golBaixo, porId[salvo.time]); torcida.pintar(porId[salvo.time], null); aviso(`${porId[salvo.time].short}: seu gol é o de baixo`); }
lados(); placar(); renderPainel();
$("carregando").hidden = true; window.__resubolOk = true;
requestAnimationFrame(quadro);
// atualiza os jogos pela ESPN (algum pode ter acontecido depois do retrato do site)
window.VCData.refreshFull(store).then(() => { if (!atual || atual.terminado) renderPainel(); }).catch(() => { /* fica com o retrato */ });

// para testes no console
window.VCResubol = { get partida() { return partida; }, jogar: jogarProximo, amistoso: jogarAmistoso, escolher: (id) => painel.querySelector(`[data-time="${id}"]`)?.click(), velocidade: (v) => (velocidade = v) };
