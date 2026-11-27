/* Queda Livre 2027 — renderização (three.js), câmera, classificação ao vivo e narração. */
import * as THREE from "../../vendor/three/three.module.js";
import RAPIER from "../../vendor/rapier/rapier.mjs";
import { construirPista, RAIO_BOLA } from "./pista.js?v=20261127b";
import { criarCorrida, PASSO } from "./fisica.js?v=20261127b";

const $ = (id) => document.getElementById(id);
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const COR = { board: 0x0e3b2c, crown: 0x0a1f17, plate: 0xf4f4ee, ink: 0x0a1f17, lamp: 0xffb300, z4: 0xc8321e, verde: 0x124636 };
const reduzMovimento = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- dados dos times ----------
const snap = window.VC_SNAPSHOT;
const TIGHT = { "Internacional": "Inter", "Athletico-PR": "Athletico", "Chapecoense": "Chape", "Red Bull Bragantino": "Bragantino" };
const TIMES = snap.teams.map((t) => ({ id: t.id, nome: TIGHT[t.short] || t.short, nomeLongo: t.name, sigla: t.abbr, cor: t.color || "#333333", alt: t.alt || "#eeeeee" }));
const porId = Object.fromEntries(TIMES.map((t) => [t.id, t]));
const fem = (t) => /Chapecoense|Chape/.test(t.nome);

// ---------- cena ----------
const canvas = $("palco"), stage = canvas.parentElement;
// celular/tablet: menos pixels, sombra mais leve e bolinhas com menos polígonos — roda liso sem perder o visual
const TOQUE = matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 600;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !TOQUE || devicePixelRatio < 2, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, TOQUE ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(COR.crown);
scene.fog = new THREE.Fog(COR.crown, 140, 560);
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 6000);

scene.add(new THREE.HemisphereLight(0xe6efe8, 0x0e3b2c, 1.15));
const sol = new THREE.DirectionalLight(0xfff4e0, 2.6);
sol.castShadow = true;
sol.shadow.mapSize.set(TOQUE ? 1024 : 2048, TOQUE ? 1024 : 2048);
Object.assign(sol.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 260 });
sol.shadow.bias = -0.0004;
sol.shadow.normalBias = 0.03;
scene.add(sol, sol.target);

function redimensionar() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
new ResizeObserver(redimensionar).observe(stage);

// ---------- texturas desenhadas em canvas ----------
function carregarImagem(src) {
  return new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
}
function luminancia(hex) {
  const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}
async function texturaBola(t) {
  const escura = luminancia(t.cor) < 0.18;
  const img = (await carregarImagem(`img/escudos/${escura ? "escuro/" : ""}${t.id}.png`)) || (await carregarImagem(`img/escudos/${t.id}.png`));
  const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 512;
  const g = cv.getContext("2d");
  g.fillStyle = t.cor; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = t.alt; g.fillRect(0, 34, 1024, 26); g.fillRect(0, 452, 1024, 26);   // frisos perto dos polos
  if (img) for (const cx of [256, 768]) {
    const k = 300 / Math.max(img.width, img.height), w = img.width * k, h = img.height * k;
    g.drawImage(img, cx - w / 2, 256 - h / 2, w, h);
  } else {
    g.fillStyle = t.alt; g.font = '900 150px "Big Shoulders Display"'; g.textAlign = "center"; g.textBaseline = "middle";
    for (const cx of [256, 768]) g.fillText(t.sigla, cx, 262);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
function texturaPlaca(texto, opts = {}) {
  const w = opts.w || 512, h = opts.h || 128;
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d");
  g.fillStyle = opts.fundo || "#0A1F17"; g.fillRect(0, 0, w, h);
  if (opts.borda) { g.fillStyle = opts.borda; g.fillRect(0, 0, w, 8); }
  g.fillStyle = opts.tinta || "#F4F4EE";
  g.font = `900 ${opts.tam || Math.round(h * 0.62)}px "Big Shoulders Display"`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(texto.toUpperCase(), w / 2, h / 2 + (opts.borda ? 6 : 3));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
function texturaXadrez(cols, rows) {
  const cv = document.createElement("canvas"); cv.width = cols * 32; cv.height = rows * 32;
  const g = cv.getContext("2d");
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { g.fillStyle = (i + j) % 2 ? "#0A1F17" : "#F4F4EE"; g.fillRect(i * 32, j * 32, 32, 32); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
  return tex;
}
function texturaCampo() {
  const cv = document.createElement("canvas"); cv.width = 2100; cv.height = 1360;
  const g = cv.getContext("2d");
  for (let i = 0; i < 21; i++) { g.fillStyle = i % 2 ? "#17553f" : "#1b5e46"; g.fillRect(i * 100, 0, 100, 1360); }
  g.strokeStyle = "rgba(244,244,238,.85)"; g.lineWidth = 8;
  g.strokeRect(60, 60, 1980, 1240);
  g.beginPath(); g.moveTo(1050, 60); g.lineTo(1050, 1300); g.stroke();
  g.beginPath(); g.arc(1050, 680, 183, 0, Math.PI * 2); g.stroke();
  g.strokeRect(60, 340, 330, 680); g.strokeRect(1710, 340, 330, 680);
  g.strokeRect(60, 520, 110, 320); g.strokeRect(1930, 520, 110, 320);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

// ---------- montagem da pista ----------
const pista = construirPista();
const caixa = new THREE.Box3();
for (const p of pista.eixo) caixa.expandByPoint(V(p));
const centroPista = caixa.getCenter(new THREE.Vector3()), tamPista = caixa.getSize(new THREE.Vector3());
const yChao = caixa.min.y - 26;

function montarPista() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pista.desenho.pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(pista.desenho.cor, 3));
  geo.setIndex(pista.desenho.idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 }));
  mesh.receiveShadow = true; mesh.castShadow = true;
  scene.add(mesh);

  const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), um = new THREE.Vector3(1, 1, 1);
  const instanciar = (lista, geo2, mat) => {
    const im = new THREE.InstancedMesh(geo2, mat, lista.length);
    lista.forEach((o, k) => { qq.set(o.q.x, o.q.y, o.q.z, o.q.w); im.setMatrixAt(k, m4.compose(V(o.pos), qq, geo2.parameters && geo2.parameters.radiusTop === 1 ? new THREE.Vector3(o.raio, 1, o.raio) : um)); });
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
  };
  instanciar(pista.pinos, new THREE.CylinderGeometry(0.2, 0.2, 1.2, 18), new THREE.MeshStandardMaterial({ color: COR.ink, roughness: 0.35, metalness: 0.4 }));
  // rebatedores: placa creme com aro escuro
  instanciar(pista.rebatedores, new THREE.CylinderGeometry(0.8, 0.8, 1.4, 40), new THREE.MeshStandardMaterial({ color: COR.plate, roughness: 0.4 }));
  instanciar(pista.rebatedores.map((r) => ({ ...r })), new THREE.TorusGeometry(0.82, 0.09, 10, 40).rotateX(Math.PI / 2).translate(0, 0.7, 0), new THREE.MeshStandardMaterial({ color: COR.ink, roughness: 0.3 }));

  // há pista (ou funil) embaixo deste ponto? (pilar ali atravessaria a calha de baixo)
  const pisaEmPista = (x, z, yTopo, sProprio = null, funilProprio = null) => {
    for (let j = 0; j < pista.N; j += 3) {
      if (sProprio != null && Math.abs(pista.info[j].s - sProprio) < 8) continue;
      const e = pista.eixo[j], yj = e[1] + pista.info[j].off;
      if (yj < yTopo - 0.5 && Math.hypot(e[0] - x, e[2] - z) < pista.info[j].w / 2 + 1.2) return true;
    }
    return pista.funis.some((f) => f !== funilProprio && f.yRim + f.borda < yTopo && Math.hypot(f.centro[0] - x, f.centro[2] - z) < f.Rr + 1.6);
  };
  // funis: cone com faixas em espiral, borda com aba, tubo e quatro pernas
  const matFunil = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05 });
  for (const f of pista.funis) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(f.desenho.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(f.desenho.cor, 3));
    g.setIndex(f.desenho.idx); g.computeVertexNormals();
    const mf = new THREE.Mesh(g, matFunil); mf.castShadow = true; mf.receiveShadow = true; scene.add(mf);
    for (let k = 0; k < 4; k++) {
      const yTopo = f.prof(f.Rr * 0.92) - (f.rotor ? 0.6 : 0.35), h = yTopo - yChao;
      const desvio = [0, 0.25, -0.25, 0.5, -0.5, 0.7, -0.7].find((d) => {
        const a = Math.PI / 4 + k * Math.PI / 2 + d;
        return !pisaEmPista(f.centro[0] + Math.cos(a) * f.Rr * 0.92, f.centro[2] + Math.sin(a) * f.Rr * 0.92, yTopo, null, f);
      });
      if (desvio === undefined) continue;
      const a = Math.PI / 4 + k * Math.PI / 2 + desvio, x = f.centro[0] + Math.cos(a) * f.Rr * 0.92, z = f.centro[2] + Math.sin(a) * f.Rr * 0.92;
      const perna = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, h, 10), new THREE.MeshStandardMaterial({ color: 0x2a6b52, roughness: 0.75 }));
      perna.position.set(x, yChao + h / 2, z); perna.castShadow = true; scene.add(perna);
    }
  }
  // dentes (semicilindros nas paredes), defletores/chicanes e o muro da bifurcação
  instanciar(pista.dentes, new THREE.CylinderGeometry(1, 1, 1.2, 28).scale(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x1c5a44, roughness: 0.55 }));
  const geoCaixa = new THREE.BoxGeometry(1, 1, 1);
  const pecas = [...pista.defletores, ...pista.divisorias];
  const imP = new THREE.InstancedMesh(geoCaixa, new THREE.MeshStandardMaterial({ color: 0x1c5a44, roughness: 0.5 }), pecas.length);
  pecas.forEach((o, k) => { qq.set(o.q.x, o.q.y, o.q.z, o.q.w); imP.setMatrixAt(k, m4.compose(V(o.pos), qq, new THREE.Vector3(o.meio[0] * 2, o.meio[1] * 2, o.meio[2] * 2))); });
  imP.castShadow = true; imP.receiveShadow = true; scene.add(imP);
  for (const dv of pista.divisorias) for (const pt of dv.pontas) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(dv.raioPonta, dv.raioPonta, dv.meio[1] * 2, 16), new THREE.MeshStandardMaterial({ color: 0x1c5a44, roughness: 0.5 }));
    c.position.copy(V(pt)); c.quaternion.set(dv.qPonta.x, dv.qPonta.y, dv.qPonta.z, dv.qPonta.w); c.castShadow = true; scene.add(c);
  }

  // pilares até o gramado (nunca embaixo de funis nem atravessando a área de pouso de um salto)
  const evitar = (s) => pista.funis.some((f) => s > f.sIn - 12 && s < f.sOut + 4) || pista.saltos.some((sa) => s > sa.sLanc - 10 && s < sa.sLanc + 4);
  const pil = [], passo = 26;
  for (let s = 10; s < pista.comprimento - 5; s += passo) {
    if (evitar(s)) continue;
    const q = pista.quadro(s), base = V(q.C).addScaledVector(V(q.N), -0.4);
    if (pisaEmPista(base.x, base.z, base.y, s)) continue;
    pil.push({ x: base.x, y: base.y, z: base.z });
  }
  const pilares = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.6, 1, 12), new THREE.MeshStandardMaterial({ color: 0x2a6b52, roughness: 0.75 }), pil.length);
  pil.forEach((p, k) => {
    const h = p.y - yChao;
    pilares.setMatrixAt(k, m4.compose(new THREE.Vector3(p.x, yChao + h / 2, p.z), new THREE.Quaternion(), new THREE.Vector3(1, h, 1)));
  });
  pilares.castShadow = true; scene.add(pilares);

  // gramado com linhas de campo
  const lado = Math.max(tamPista.x, tamPista.z) * 1.6 + 120;
  const campo = new THREE.Mesh(new THREE.PlaneGeometry(lado * 1.544, lado), new THREE.MeshStandardMaterial({ map: texturaCampo(), roughness: 1 }));
  campo.rotation.x = -Math.PI / 2; campo.position.set(centroPista.x, yChao, centroPista.z); campo.receiveShadow = true;
  scene.add(campo);

  // torres de refletores nos cantos
  const torreMat = new THREE.MeshStandardMaterial({ color: 0x0b3125, roughness: 0.7 });
  const luzMat = new THREE.MeshStandardMaterial({ color: COR.plate, emissive: 0xfff4dc, emissiveIntensity: 1.6 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = centroPista.x + sx * lado * 0.62, z = centroPista.z + sz * lado * 0.4, h = caixa.max.y - yChao + 30;
    const poste = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, h, 12), torreMat); poste.position.set(x, yChao + h / 2, z); scene.add(poste);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(16, 7, 2.5), luzMat); cab.position.set(x, yChao + h + 2, z); cab.lookAt(centroPista.x, caixa.min.y, centroPista.z); scene.add(cab);
  }

  // linha e arco de chegada
  const ch = pista.chegada, chq = new THREE.Quaternion(ch.q.x, ch.q.y, ch.q.z, ch.q.w);
  const faixa = new THREE.Mesh(new THREE.PlaneGeometry(ch.largura - 0.3, 1.4), new THREE.MeshStandardMaterial({ map: texturaXadrez(Math.round(ch.largura / 0.7), 2), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
  faixa.quaternion.copy(chq).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)));
  faixa.position.copy(V(ch.pos)).addScaledVector(V(ch.N), 0.03);
  faixa.receiveShadow = true; scene.add(faixa);
  const postoMat = new THREE.MeshStandardMaterial({ color: COR.ink, roughness: 0.5 });
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.2, 0.5), postoMat);
    p.position.copy(V(ch.pos)).addScaledVector(V(ch.R), sx * (ch.largura / 2 + 0.6)).addScaledVector(V(ch.N), 2.6);
    p.quaternion.copy(chq); p.castShadow = true; scene.add(p);
  }
  const faixaArco = new THREE.Mesh(new THREE.BoxGeometry(ch.largura + 1.7, 1.3, 0.3), [
    postoMat, postoMat, postoMat, postoMat,
    new THREE.MeshStandardMaterial({ map: texturaPlaca("Chegada", { w: 1024, h: 128, fundo: "#F4F4EE", tinta: "#0A1F17" }) }),
    new THREE.MeshStandardMaterial({ map: texturaPlaca("Chegada", { w: 1024, h: 128, fundo: "#F4F4EE", tinta: "#0A1F17" }) }),
  ]);
  faixaArco.position.copy(V(ch.pos)).addScaledVector(V(ch.N), 5.0);
  faixaArco.quaternion.copy(chq); faixaArco.castShadow = true; scene.add(faixaArco);

  // parede do fundo
  const f = pista.fundo, fundo = new THREE.Mesh(new THREE.BoxGeometry(f.meio[0] * 2, f.meio[1] * 2, f.meio[2] * 2), new THREE.MeshStandardMaterial({ color: COR.verde, roughness: 0.7 }));
  fundo.position.copy(V(f.pos)); fundo.quaternion.set(f.q.x, f.q.y, f.q.z, f.q.w); fundo.receiveShadow = true; scene.add(fundo);
}

// obstáculos móveis (malhas sincronizadas com os corpos cinemáticos)
const matMovel = new THREE.MeshStandardMaterial({ color: COR.lamp, roughness: 0.35, metalness: 0.15 });
let malhasHelices = [], malhasPistoes = [], malhasMartelos = [], malhasEstacas = [], malhasMoinhos = [], malhasCortinas = [], malhasRotores = [], malhasFlipers = [], malhaPortao = null, portaoDescendo = 0;
function montarMoveis() {
  malhasRotores = pista.funis.filter((f) => f.rotor).map((f) => {
    const R = f.rotor, g = new THREE.Group();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(R.desenho.pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(R.desenho.cor, 3));
    geo.setIndex(R.desenho.idx); geo.computeVertexNormals();
    const disco = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05 }));
    disco.receiveShadow = true; disco.castShadow = true; g.add(disco);
    const matPa = new THREE.MeshStandardMaterial({ color: 0x1c5a44, roughness: 0.45 }), matTopo = new THREE.MeshStandardMaterial({ color: COR.plate, roughness: 0.5 });
    for (const pa of R.pas) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(pa.meio[0] * 2, pa.meio[1] * 2, pa.meio[2] * 2), matPa);
      const topo = new THREE.Mesh(new THREE.BoxGeometry(pa.meio[0] * 2, 0.08, pa.meio[2] * 2 + 0.04), matTopo);
      topo.position.y = pa.meio[1]; m.add(topo);
      m.position.set(pa.pos[0], pa.pos[1], pa.pos[2]); m.quaternion.set(pa.q.x, pa.q.y, pa.q.z, pa.q.w);
      m.castShadow = true; g.add(m);
    }
    g.position.set(R.origem[0], R.origem[1], R.origem[2]);
    scene.add(g); return g;
  });
  malhasHelices = pista.helices.map((h) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(h.meio[0] * 2, h.meio[1] * 2, h.meio[2] * 2), matMovel);
    const eixo = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.1, 16), new THREE.MeshStandardMaterial({ color: COR.ink }));
    eixo.position.y = 0.2; m.add(eixo);
    m.castShadow = true; scene.add(m); return m;
  });
  malhasPistoes = pista.pistoes.map((p) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(p.meio[0] * 2, p.meio[1] * 2, p.meio[2] * 2), matMovel);
    m.castShadow = true; scene.add(m); return m;
  });
  const matEscuro = new THREE.MeshStandardMaterial({ color: COR.ink, roughness: 0.4, metalness: 0.3 });
  const matPortico = new THREE.MeshStandardMaterial({ color: 0x1c5a44, roughness: 0.6 });
  malhasMartelos = pista.martelos.map((m) => {
    const g = new THREE.Group();
    const braco = new THREE.Mesh(new THREE.BoxGeometry(0.24, m.braco, 0.24), matEscuro); braco.position.y = -m.braco / 2;
    const cabeca = new THREE.Mesh(new THREE.BoxGeometry(m.cabeca[0] * 2, m.cabeca[1] * 2, m.cabeca[2] * 2), matMovel); cabeca.position.y = -m.braco;
    braco.castShadow = cabeca.castShadow = true; g.add(braco, cabeca); scene.add(g);
    // pórtico fixo: duas colunas e a travessa onde o martelo balança
    const q = new THREE.Quaternion(m.q.x, m.q.y, m.q.z, m.q.w), R = V(m.R), N = V(m.N);
    const trav = new THREE.Mesh(new THREE.BoxGeometry(m.largura + 1.6, 0.32, 0.32), matPortico);
    trav.position.copy(V(m.pivo)).addScaledVector(N, 0.2); trav.quaternion.copy(q); trav.castShadow = true; scene.add(trav);
    for (const sx of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.0, 0.32), matPortico);
      col.position.copy(V(m.pivo)).addScaledVector(R, sx * (m.largura / 2 + 0.65)).addScaledVector(N, -2.3); col.quaternion.copy(q); col.castShadow = true; scene.add(col);
    }
    return g;
  });
  // flíperes: bastão âmbar com eixo escuro, girando em torno do pino na ponta
  malhasFlipers = pista.flipers.map((p) => {
    const g = new THREE.Group();
    const bastao = new THREE.Mesh(new THREE.BoxGeometry(p.meio[0] * 2, p.meio[1] * 2, p.meio[2] * 2), matMovel);
    bastao.position.x = p.meio[0]; bastao.castShadow = true;
    const eixo = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, p.meio[1] * 2 + 0.3, 16), matEscuro);
    g.add(bastao, eixo); g.position.copy(V(p.pivo)); scene.add(g); return g;
  });
  malhasEstacas = pista.estacas.map((e) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(e.raio, e.raio, e.meiaAltura * 2, 20), matMovel);
    c.castShadow = true; scene.add(c); return c;
  });
  malhasMoinhos = pista.moinhos.map((m) => {
    const g = new THREE.Group();
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(m.braco * 2, 0.6, 0.24), matMovel), b2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.6, m.braco * 2), matMovel);
    const cubo = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.0, 16), matEscuro); cubo.position.y = 0.2;
    b1.castShadow = b2.castShadow = true; g.add(b1, b2, cubo); scene.add(g); return g;
  });
  malhasCortinas = pista.cortinas.map((c) => {
    const pl = new THREE.Mesh(new THREE.BoxGeometry(c.meio[0] * 2, c.meio[1] * 2, c.meio[2] * 2), new THREE.MeshStandardMaterial({ color: COR.lamp, roughness: 0.45, transparent: true, opacity: 0.88 }));
    pl.castShadow = true; scene.add(pl);
    const eixo = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, c.meio[0] * 2 + 0.8, 10).rotateZ(Math.PI / 2), matEscuro);
    eixo.position.copy(V(c.dobradica)); eixo.quaternion.set(c.q.x, c.q.y, c.q.z, c.q.w); scene.add(eixo);
    return pl;
  });
  const pt = pista.portao;
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 64;
  const g = cv.getContext("2d");
  for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "#C8321E" : "#F4F4EE"; g.fillRect(i * 32, 0, 32, 64); }
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  malhaPortao = new THREE.Mesh(new THREE.BoxGeometry(pt.meio[0] * 2, pt.meio[1] * 2, pt.meio[2] * 2), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.5 }));
  malhaPortao.position.copy(V(pt.pos)); malhaPortao.quaternion.set(pt.q.x, pt.q.y, pt.q.z, pt.q.w);
  malhaPortao.castShadow = true; scene.add(malhaPortao);
}

// ---------- bolinhas ----------
const geoBola = new THREE.SphereGeometry(RAIO_BOLA, TOQUE ? 32 : 48, TOQUE ? 22 : 32);
const malhasBolas = {}, etiquetas = {}, destaque = new Set();
async function montarBolas() {
  await Promise.all(TIMES.map(async (t) => {
    const mat = new THREE.MeshPhysicalMaterial({ map: await texturaBola(t), roughness: 0.26, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.08 });
    const m = new THREE.Mesh(geoBola, mat);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m); malhasBolas[t.id] = m;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texturaPlaca(t.sigla, { w: 192, h: 72, fundo: "#F4F4EE", tinta: "#0A1F17" }), depthWrite: false }));
    sp.scale.set(1.15, 0.43, 1); sp.renderOrder = 5; sp.visible = false; sp.userData.op = 0; scene.add(sp); etiquetas[t.id] = sp;
  }));
}

// ---------- corrida ----------
let corrida = null, rodando = false, velocidade = 1, acumulado = 0, eventoLido = 0, iniciadaEm = 0;
let meuTime = localStorage.getItem("vc-meu-time") || "";
const fmtTempo = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1).replace(".", ","); };
const fmtRelogio = (t) => { const m = Math.floor(t / 60), s = Math.floor(t - m * 60); return m + ":" + (s < 10 ? "0" : "") + s; };
const secaoDe = (s) => (pista.secoes.find((x) => s >= x.s0 && s < x.s1) || pista.secoes[pista.secoes.length - 1]).nome;

function novaCorrida() {
  if (corrida) { try { corrida.world.free(); } catch (e) { /* ok */ } }
  // semente sorteada pelo navegador (31 bits): todo time tem a mesma chance em toda raia
  const sorteio = crypto.getRandomValues(new Uint32Array(1))[0];
  corrida = criarCorrida(RAPIER, pista, TIMES, { semente: (sorteio % 2147483645) + 1 });
  eventoLido = 0; acumulado = 0; rodando = true; iniciadaEm = 0;
  malhaPortao.visible = true; portaoDescendo = 0;
  malhaPortao.position.copy(V(pista.portao.pos));
  $("feed").innerHTML = ""; $("resultado").hidden = true;
  ultimaOrdem = {}; liderAnterior = null;
  contagem();
}
function contagem() {
  const el = $("contagem"); el.hidden = false;
  const passos = ["3", "2", "1", "Já!"];
  passos.forEach((txt, k) => setTimeout(() => {
    el.innerHTML = `<b class="${txt === "Já!" ? "go" : ""}">${txt}</b>`;
    if (txt === "Já!") { corrida.abrirPortao(); portaoDescendo = 0.001; narrar("Portão aberto: <b>20 escudos</b> ladeira abaixo."); }
  }, 900 + k * 900));
  setTimeout(() => { el.hidden = true; el.innerHTML = ""; }, 900 + passos.length * 900 + 500);
}

// ---------- classificação ao vivo ----------
const altLinha = () => parseFloat(getComputedStyle(rankEl).getPropertyValue("--alt")) || 32; // altura de cada linha (px), definida no CSS
const rankEl = $("rank"), linhas = {};
let ultimaOrdem = {}, liderAnterior = null, liderDesde = 0;
function montarTabela() {
  rankEl.innerHTML = "";
  rankEl.style.height = TIMES.length * altLinha() + "px";
  TIMES.forEach((t) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="p num">–</span><img class="crest" src="img/escudos/${t.id}.png" alt=""><span class="n"><span class="nome">${t.nome}</span><span class="sig">${t.sigla}</span></span><span class="gap"></span>`;
    li.title = "Seguir " + t.nome;
    li.addEventListener("click", () => { escolherTime(t.id); trocarCamera("time"); });
    rankEl.appendChild(li); linhas[t.id] = li;
  });
  const z = document.createElement("div"); z.className = "z4-line"; z.id = "z4-line";
  rankEl.appendChild(z);
}
function atualizarTabela() {
  const cl = corrida.classificacao(), lider = cl[0], ALT = altLinha();
  rankEl.style.height = TIMES.length * ALT + "px";
  const zl = $("z4-line"); if (zl) zl.style.transform = `translateY(${(TIMES.length - 4) * ALT - 3}px)`;
  cl.forEach((b, k) => {
    const li = linhas[b.time.id];
    li.style.transform = `translateY(${k * ALT}px)`;
    li.querySelector(".p").textContent = corrida.estado.largou ? k + 1 : "–";
    const g = li.querySelector(".gap");
    if (b.chegou) g.textContent = fmtTempo(b.tempo);
    else if (!corrida.estado.largou) g.textContent = "raia " + b.raia;
    else if (k === 0) g.textContent = "líder";
    else {
      const d = Math.max(0, lider.s - b.s);
      g.textContent = d < 0.5 ? "colado" : "−" + (d < 10 ? d.toFixed(1).replace(".", ",") : d.toFixed(0)) + " m";
    }
    li.classList.toggle("z4", corrida.estado.largou && k >= TIMES.length - 4);
    li.classList.toggle("done", b.chegou);
    li.classList.toggle("mine", b.time.id === meuTime);
    const antes = ultimaOrdem[b.time.id];
    const tras = cl[k + 1];
    if (antes != null && k < antes && !reduzMovimento && (!tras || b.chegou || b.s - tras.s > 0.6)) { li.classList.remove("up"); void li.offsetWidth; li.classList.add("up"); }
    ultimaOrdem[b.time.id] = k;
  });
  // narração: troca de liderança (só depois de estável por 1,5 s)
  const agora = corrida.estado.t;
  if (corrida.estado.largou && !lider.chegou) {
    if (liderAnterior !== lider.time.id) { liderAnterior = lider.time.id; liderDesde = agora; }
    else if (liderDesde && agora - liderDesde > 1.5) { narrar(`<b>${lider.time.nome}</b> ${fem(lider.time) ? "assume" : "assume"} a ponta ${naSecao(lider.s)}.`); liderDesde = 0; }
  }
  $("trecho").textContent = corrida.estado.largou ? (lider.chegou ? "Chegada" : "Líder: " + secaoDe(lider.s)) : "Na largada";
}
function narrar(html) {
  const f = $("feed"), p = document.createElement("p");
  p.innerHTML = html; f.prepend(p);
  while (f.children.length > 3) f.lastElementChild.remove();
}
let centrifugaFreou = false;
function lerEventos() {
  const ev = corrida.estado.eventos;
  for (; eventoLido < ev.length; eventoLido++) {
    const e = ev[eventoLido];
    if (e.tipo === "chegada") {
      const t = porId[e.id];
      if (e.lugar === 1) narrar(`<b>${t.nome}</b> cruza a linha: ${fem(t) ? "campeã" : "campeão"} de 2027!`);
      else if (e.lugar > TIMES.length - 4) narrar(`<b>${t.nome}</b> chega em ${e.lugar}º e cai para a Série B.`);
      else if (e.lugar <= 4) narrar(`<b>${t.nome}</b> chega em ${e.lugar}º.`);
    } else if (e.tipo === "centrifuga") {
      narrar(`A <b>${e.nome}</b> freia com ${e.dentro} ${e.dentro > 1 ? "bolinhas" : "bolinha"} dentro: quem chegar primeiro ao ralo escapa.`);
      centrifugaFreou = true;
    } else if (e.tipo === "escapou" && centrifugaFreou) {
      narrar(`<b>${porId[e.id].nome}</b> escapa primeiro da ${e.nome}.`);
      centrifugaFreou = false;
    } else if (e.tipo === "fim") mostrarResultado();
  }
}

// ---------- resultado ----------
function mostrarResultado() {
  rodando = false;
  const cl = corrida.classificacao(), z4 = cl.slice(-4), camp = cl[0].time;
  const linha = (b, k) => `<li class="${k >= TIMES.length - 4 ? "z4" : ""}"><span class="p">${k + 1}</span><img src="img/escudos/${b.time.id}.png" alt=""><span>${b.time.nome}</span><span class="t">${b.chegou ? fmtTempo(b.tempo) : "não chegou"}</span></li>`;
  const meio = Math.ceil(cl.length / 2);
  $("res-corpo").innerHTML = `
    <div class="champ"><img src="img/escudos/${camp.id}.png" alt=""><div><span>${fem(camp) ? "Campeã" : "Campeão"} de 2027 · ${fmtTempo(cl[0].tempo)}</span><b>${camp.nome}</b></div></div>
    <div class="res-cols"><ol>${cl.slice(0, meio).map((b, k) => linha(b, k)).join("")}</ol><ol>${cl.slice(meio).map((b, k) => linha(b, k + meio)).join("")}</ol></div>
    <p class="res-z4">Caíram para a Série B: <b>${z4.map((b) => b.time.nome).join(", ")}</b>.</p>`;
  $("resultado").hidden = false;
  $("res-nova").focus();
}
$("res-nova").addEventListener("click", novaCorrida);
$("res-fechar").addEventListener("click", () => { $("resultado").hidden = true; });
$("res-copiar").addEventListener("click", () => {
  const cl = corrida.classificacao();
  const txt = "Queda Livre 2027 — Brasileirão das bolinhas\n" + cl.map((b, k) => `${k + 1}. ${b.time.nome}${b.chegou ? " (" + fmtTempo(b.tempo) + ")" : ""}`).join("\n") + "\n" + location.href;
  navigator.clipboard && navigator.clipboard.writeText(txt).then(() => { $("res-copiar").textContent = "Copiado!"; setTimeout(() => ($("res-copiar").textContent = "Copiar resultado"), 1800); });
});
$("nova").addEventListener("click", novaCorrida);
addEventListener("keydown", (e) => { if (e.key === "Escape") $("resultado").hidden = true; });

// ---------- controles ----------
function escolherTime(id) {
  meuTime = id; localStorage.setItem("vc-meu-time", id);
  $("meu-time").value = id;
}
const sel = $("meu-time");
sel.innerHTML = `<option value="">Escolha…</option>` + TIMES.slice().sort((a, b) => a.nome.localeCompare(b.nome)).map((t) => `<option value="${t.id}">${t.nome}</option>`).join("");
sel.value = meuTime;
sel.addEventListener("change", () => { escolherTime(sel.value); if (sel.value) trocarCamera("time"); });
let modoCam = "diretor";
function trocarCamera(m) {
  if (m === "time" && !meuTime) { sel.focus(); return; }
  if (m !== modoCam) transicao = 1.4;
  modoCam = m;
  const cs = $("cam-sel"); if (cs && cs.value !== m) cs.value = m;
  document.querySelectorAll("[data-cam]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cam === m)));
}
document.querySelectorAll("[data-cam]").forEach((b) => b.addEventListener("click", () => trocarCamera(b.dataset.cam)));
$("cam-sel").addEventListener("change", (e) => trocarCamera(e.target.value));
$("vel-sel").addEventListener("change", (e) => {
  velocidade = Number(e.target.value);
  document.querySelectorAll("[data-vel]").forEach((x) => x.setAttribute("aria-pressed", String(Number(x.dataset.vel) === velocidade)));
});
document.querySelectorAll("[data-vel]").forEach((b) => b.addEventListener("click", () => {
  velocidade = Number(b.dataset.vel); $("vel-sel").value = String(velocidade);
  document.querySelectorAll("[data-vel]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
}));

// ---------- câmera: controles ----------
// Botão esquerdo: gira a câmera automática (ou orbita, na livre). Botão do meio (clique do scroll) ou direito:
// arrasta a câmera livremente. Roda: aproxima/afasta. W A S D / Q E: voa (Shift = rápido). Duplo clique: volta ao Diretor.
let giro = 0, inclina = 0, zoom = 1, arrastando = null;
const livre = { alvo: new THREE.Vector3(), dist: 30, az: 0, el: 0.6 };
const teclas = new Set();
function entrarLivre() {
  livre.alvo.copy(alvoSuave);
  const d = camera.position.clone().sub(alvoSuave);
  livre.dist = Math.max(3, d.length()); livre.az = Math.atan2(d.z, d.x); livre.el = Math.asin(Math.max(-0.99, Math.min(0.99, d.y / livre.dist)));
  trocarCamera("livre");
}
canvas.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); });
canvas.addEventListener("auxclick", (e) => e.preventDefault());
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
// toque: 1 dedo gira (ou orbita, na livre) · pinça aproxima · 2 dedos arrastando movem a câmera livre · toque duplo: Diretor
const toques = new Map();
let gesto = null, ultimoToque = 0, panAcum = 0;
const medirGesto = () => {
  const [a, b] = [...toques.values()];
  return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
};
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch") return;
  toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (toques.size === 1) {
    const agora = performance.now();
    if (agora - ultimoToque < 300) { giro = 0; inclina = 0; zoom = 1; trocarCamera("diretor"); }
    ultimoToque = agora;
    arrastando = { tipo: modoCam === "livre" ? "orbitar" : "girar", x: e.clientX, y: e.clientY };
  } else if (toques.size === 2) { arrastando = null; gesto = medirGesto(); panAcum = 0; }
}, true);
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "touch" || !toques.has(e.pointerId)) return;
  toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (toques.size !== 2 || !gesto) return;
  e.stopImmediatePropagation();
  const g = medirGesto(), razao = g.dist / gesto.dist, dx = g.mx - gesto.mx, dy = g.my - gesto.my;
  if (modoCam === "livre") livre.dist = Math.max(2, Math.min(900, livre.dist / razao));
  else zoom = Math.max(0.35, Math.min(3, zoom / razao));
  panAcum += Math.hypot(dx, dy);
  if (panAcum > 18 && modoCam !== "livre") entrarLivre();
  if (modoCam === "livre") {
    const dir = new THREE.Vector3(), cima = new THREE.Vector3();
    camera.matrixWorld.extractBasis(dir, cima, new THREE.Vector3());
    livre.alvo.addScaledVector(dir, -dx * livre.dist * 0.0022).addScaledVector(cima, dy * livre.dist * 0.0022);
  }
  gesto = g;
}, true);
const fimToque = (e) => {
  if (e.pointerType !== "touch") return;
  toques.delete(e.pointerId);
  if (toques.size < 2) gesto = null;
  if (toques.size === 1) { const [p] = [...toques.values()]; arrastando = { tipo: modoCam === "livre" ? "orbitar" : "girar", x: p.x, y: p.y }; }
  if (toques.size === 0) arrastando = null;
};
canvas.addEventListener("pointerup", fimToque, true);
canvas.addEventListener("pointercancel", fimToque, true);

canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "touch") return;
  if (e.button === 1 || e.button === 2) { e.preventDefault(); if (modoCam !== "livre") entrarLivre(); arrastando = { tipo: "mover", x: e.clientX, y: e.clientY }; }
  else arrastando = { tipo: modoCam === "livre" ? "orbitar" : "girar", x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!arrastando || (e.pointerType === "touch" && toques.size > 1)) return;
  const dx = e.clientX - arrastando.x, dy = e.clientY - arrastando.y;
  arrastando.x = e.clientX; arrastando.y = e.clientY;
  if (arrastando.tipo === "mover") {
    const dir = new THREE.Vector3(), cima = new THREE.Vector3();
    camera.matrixWorld.extractBasis(dir, cima, new THREE.Vector3());
    livre.alvo.addScaledVector(dir, -dx * livre.dist * 0.0016).addScaledVector(cima, dy * livre.dist * 0.0016);
  } else if (arrastando.tipo === "orbitar") {
    livre.az += dx * 0.006; livre.el = Math.max(-0.25, Math.min(1.5, livre.el + dy * 0.005));
  } else {
    giro -= dx * 0.006; inclina = Math.max(-0.5, Math.min(0.9, inclina + dy * 0.004));
  }
});
canvas.addEventListener("pointerup", () => { arrastando = null; });
canvas.addEventListener("dblclick", () => { giro = 0; inclina = 0; zoom = 1; trocarCamera("diretor"); });
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const f = e.deltaY > 0 ? 1.12 : 0.89;
  if (modoCam === "livre") livre.dist = Math.max(2, Math.min(900, livre.dist * f)); else zoom = Math.max(0.35, Math.min(3, zoom * f));
}, { passive: false });
addEventListener("keydown", (e) => {
  if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if ("wasdqe".includes(k) && k.length === 1) { if (modoCam !== "livre") entrarLivre(); teclas.add(k); }
  if (e.key === "Shift") teclas.add("shift");
});
addEventListener("keyup", (e) => { teclas.delete(e.key.toLowerCase()); if (e.key === "Shift") teclas.delete("shift"); });

// ---------- câmera de transmissão ----------
// Pensada como a transmissão de uma corrida de verdade:
//  · um "drone" anda sobre um trilho (o eixo da pista suavizado), atrás do foco e acima das paredes;
//  · tudo passa por molas criticamente amortecidas (SmoothDamp): nada salta, a câmera acelera e freia;
//  · a física confere a linha de visão (raio contra a geometria fixa): se uma parede ou outro trecho da
//    pista tapa a bolinha, a câmera sobe (ou chega mais perto) até enxergar;
//  · onde há pista por cima (pouso embaixo da borda de um salto, calha embaixo de um funil) ela passa POR
//    CIMA, nunca por dentro;
//  · nos funis vira grua: enquadra a cuba inteira de cima e só desce quando a bolinha saiu de baixo dela;
//  · o Diretor escolhe QUEM acompanhar; se o novo foco está longe, corta (escurece) em vez de atravessar
//    o cenário voando.
const cimaMundo = new THREE.Vector3(0, 1, 0);
let anguloPanorama = 0, transicao = 0, relogioCam = 0, simulando = false;
const medidas = { cortes: 0 };
const limitar = (x, a, b) => Math.max(a, Math.min(b, x));

function amortecer(atual, alvo, vel, tempo, dt, max = Infinity) {
  const omega = 2 / Math.max(0.0001, tempo), x = omega * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  let mud = atual - alvo;
  const maxMud = max * tempo;
  mud = Math.max(-maxMud, Math.min(maxMud, mud));
  const alvo2 = atual - mud, tmp = (vel.v + omega * mud) * dt;
  vel.v = (vel.v - omega * tmp) * e;
  let out = alvo2 + (mud + tmp) * e;
  if ((alvo - atual > 0) === (out > alvo)) { out = alvo; vel.v = 0; }
  return out;
}
function amortecerV(atual, alvo, vels, tempo, dt) {
  atual.x = amortecer(atual.x, alvo.x, vels[0], tempo, dt);
  atual.y = amortecer(atual.y, alvo.y, vels[1], tempo, dt);
  atual.z = amortecer(atual.z, alvo.z, vels[2], tempo, dt);
}
const suaveE = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ---- linha de visão: raio contra a geometria FIXA (bolinhas e peças móveis não contam)
const raioCam = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
const QF = RAPIER.QueryFilterFlags || {};
const FILTRO_FIXO = (QF.ONLY_FIXED ?? 6) | (QF.EXCLUDE_SENSORS ?? 8);
function tapado(de, para, folga = 0.7) {
  if (!corrida) return false;
  const dx = para.x - de.x, dy = para.y - de.y, dz = para.z - de.z, d = Math.hypot(dx, dy, dz);
  if (d <= folga + 0.05) return false;
  raioCam.origin = { x: de.x, y: de.y, z: de.z };
  raioCam.dir = { x: dx / d, y: dy / d, z: dz / d };
  return corrida.world.castRay(raioCam, d - folga, true, FILTRO_FIXO, undefined, undefined, undefined, naoFino) != null;
}
const naoFino = (col) => col.shapeType() !== RAPIER.ShapeType.Cylinder;
function oQueTapa(de, para) {
  const dx = para.x - de.x, dy = para.y - de.y, dz = para.z - de.z, d = Math.hypot(dx, dy, dz);
  raioCam.origin = { x: de.x, y: de.y, z: de.z }; raioCam.dir = { x: dx / d, y: dy / d, z: dz / d };
  const h = corrida.world.castRay(raioCam, d, true, FILTRO_FIXO, undefined, undefined, undefined, naoFino);
  if (!h) return null;
  const t = h.timeOfImpact, py = de.y + (dy / d) * t, sh = h.collider.shapeType();
  return { forma: sh === RAPIER.ShapeType.TriMesh ? "malha" : sh === RAPIER.ShapeType.Cuboid ? "caixa" : String(sh), aDist: +t.toFixed(1), de: +d.toFixed(1), yRel: +(py - para.y).toFixed(1) };
}
function distGeometria(p) {
  if (!corrida) return Infinity;
  const h = corrida.world.projectPoint({ x: p.x, y: p.y, z: p.z }, true, FILTRO_FIXO);
  return h ? Math.hypot(h.point.x - p.x, h.point.y - p.y, h.point.z - p.z) : Infinity;
}

// ---- trilho suavizado (média gaussiana de ±8 m do chão da pista)
const NA = pista.N, IA = pista.info, EA = pista.eixo;
const sAm = Float64Array.from(IA, (x) => x.s);
const chao = Float64Array.from(EA, (p, i) => p[1] + IA[i].off);
const trechoDe = new Int16Array(NA);
pista.runs.forEach((r, k) => { for (let i = r.i0; i <= r.i1; i++) trechoDe[i] = k; });
const trilho = new Float32Array(NA * 3);
for (let i = 0; i < NA; i++) {
  let sx = 0, sy = 0, sz = 0, sw = 0;
  for (let j = Math.max(0, i - 22); j <= Math.min(NA - 1, i + 22); j++) {
    const d = sAm[j] - sAm[i];
    if (Math.abs(d) > 8) continue;
    const w = Math.exp(-(d * d) / (2 * 3.5 * 3.5));
    sx += EA[j][0] * w; sy += chao[j] * w; sz += EA[j][2] * w; sw += w;
  }
  trilho[i * 3] = sx / sw; trilho[i * 3 + 1] = sy / sw; trilho[i * 3 + 2] = sz / sw;
}
// O que há EM CIMA de cada ponto (outro trecho da pista, a cuba de um funil): até onde dá para subir
// passando por baixo (teto) e a que altura é preciso ir para passar por cima (sobre).
const teto = new Float32Array(NA).fill(1e9), sobre = new Float32Array(NA);
for (let i = 0; i < NA; i += 2) {
  let t = 1e9, so = 0;
  for (let j = 0; j < NA; j += 3) {
    if (trechoDe[i] === trechoDe[j] && Math.abs(sAm[i] - sAm[j]) < 30) continue;
    const dy = chao[j] - chao[i];
    if (dy <= 0 || dy > 40) continue;
    if (Math.hypot(EA[j][0] - EA[i][0], EA[j][2] - EA[i][2]) < (IA[i].w + IA[j].w) / 2 + 3) { t = Math.min(t, dy - 0.6); so = Math.max(so, dy + IA[j].parede + 1.6); }
  }
  for (const f of pista.funis) {
    if (f.yFuro <= chao[i] + 0.5) continue;
    if (Math.hypot(EA[i][0] - f.centro[0], EA[i][2] - f.centro[2]) < f.Rr + 2) { t = Math.min(t, f.yFuro - 1.2 - chao[i]); so = Math.max(so, f.yRim + f.borda + 1.8 - chao[i]); }
  }
  teto[i] = t; sobre[i] = so;
  if (i + 1 < NA) { teto[i + 1] = t; sobre[i + 1] = so; }
}
// Altura mínima e máxima ABSOLUTAS da câmera em cada ponto do trilho: acima das paredes; onde não cabe
// por baixo do que está em cima, por cima dele. A mínima vira rampa (0,5 m por metro de pista), então a
// câmera sobe antes do obstáculo e desce depois, como uma grua, sem degrau.
const yMin = new Float32Array(NA), yMax = new Float32Array(NA);
for (let i = 0; i < NA; i++) {
  const piso = IA[i].parede + 1.9;
  if (teto[i] - 2.4 >= piso + 0.8) { yMin[i] = chao[i] + piso; yMax[i] = chao[i] + teto[i] - 2.4; }
  else { yMin[i] = chao[i] + Math.max(piso, sobre[i]); yMax[i] = 1e9; }
}
for (let i = 1; i < NA; i++) yMin[i] = Math.max(yMin[i], yMin[i - 1] - 0.5 * (sAm[i] - sAm[i - 1]));
for (let i = NA - 2; i >= 0; i--) yMin[i] = Math.max(yMin[i], yMin[i + 1] - 0.5 * (sAm[i + 1] - sAm[i]));

function idxS(s) { let lo = 0, hi = NA - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sAm[m] < s) lo = m + 1; else hi = m; } return lo; }
function pontoTrilho(s, out) {
  const i = idxS(s), j = Math.max(0, i - 1);
  const t = sAm[i] > sAm[j] ? Math.max(0, Math.min(1, (s - sAm[j]) / (sAm[i] - sAm[j]))) : 0;
  return out.set(trilho[j * 3] + (trilho[i * 3] - trilho[j * 3]) * t, trilho[j * 3 + 1] + (trilho[i * 3 + 1] - trilho[j * 3 + 1]) * t, trilho[j * 3 + 2] + (trilho[i * 3 + 2] - trilho[j * 3 + 2]) * t);
}

// ---- funis: grua por cima da cuba
// sLivre: primeiro ponto da calha seguinte que já está fora de baixo da cuba
const livreDe = new Map();
for (const f of pista.funis) {
  let i = idxS(f.sOut);
  while (i < NA - 1 && Math.hypot(EA[i][0] - f.centro[0], EA[i][2] - f.centro[2]) < f.Rr + 2.4) i++;
  livreDe.set(f, sAm[i]);
}
// peso da grua: sobe nos 12 m antes da borda, fica enquanto a bolinha está no funil ou embaixo dele, desce em 14 m
function vistaFunil(s) {
  for (const f of pista.funis) {
    const sL = livreDe.get(f);
    let p = 0;
    if (s > f.sIn - 12 && s < f.sIn) p = suaveE((s - (f.sIn - 12)) / 12);
    else if (s >= f.sIn && s <= sL) p = 1;
    else if (s > sL && s < sL + 14) p = 1 - suaveE((s - sL) / 14);
    if (p > 0) return { f, p };
  }
  return null;
}
// pose da grua: enquadra a cuba inteira; o ângulo é escolhido testando a visão de 9 pontos da cuba
const gruas = new Map();
function gruaDe(f) {
  const asp = Math.round(camera.aspect * 5) / 5;
  const g0 = gruas.get(f);
  if (g0 && g0.asp === asp) return g0;
  const meiaV = (camera.fov * Math.PI) / 360, meia = Math.min(meiaV, Math.atan(Math.tan(meiaV) * camera.aspect));
  const dist = ((f.Rr + 0.8) / Math.sin(meia)) * 1.02;
  const olhar = new THREE.Vector3(f.centro[0], f.yRim - f.D * 0.45, f.centro[2]);
  const amostras = [new THREE.Vector3(f.centro[0], f.yFuro + 0.5, f.centro[2])];
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, r = f.rotor ? f.Rr - 0.5 : f.Rr * 0.72; amostras.push(new THREE.Vector3(f.centro[0] + Math.cos(a) * r, f.prof(r) + 0.5, f.centro[2] + Math.sin(a) * r)); }
  // de preferência do lado oposto à entrada: as bolinhas chegam pelo alto do quadro e giram na frente da câmera
  const base = Math.atan2(f.lado * f.perp[2], f.lado * f.perp[0]);
  let melhor = null;
  for (const el of f.rotor ? [1.25, 1.12, 1.38] : [1.12, 1.0, 1.25]) {
    for (const d of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.0, -2.0, 2.5, -2.5, Math.PI]) {
      const az = base + d;
      const pos = olhar.clone().add(new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).multiplyScalar(dist));
      const vis = amostras.filter((a) => !tapado(pos, a, 0.5)).length;
      const nota = vis * 10 - Math.abs(d) - Math.abs(el - (f.rotor ? 1.25 : 1.12)) * 4 - (distGeometria(pos) < 3 ? 30 : 0);
      if (!melhor || nota > melhor.nota) melhor = { nota, pos };
    }
  }
  const g = { asp, pos: melhor.pos, olhar };
  if (corrida) gruas.set(f, g);
  return g;
}
// enquanto a câmera está perto de um funil, ela não desce abaixo da borda dentro do raio da cuba
// (e fora dele a exigência cai 0,9 m por metro: o caminho de entrada e saída vira um arco de grua)
function sobreFunil(pos, f) {
  const r = Math.hypot(pos.x - f.centro[0], pos.z - f.centro[2]), lim = f.Rr + 2.2, topo = f.yRim + f.borda + 2.6;
  const precisa = r < lim ? topo : topo - 0.9 * (r - lim);
  if (pos.y < precisa) pos.y = precisa;
}

// Perfil de elevação: para cada ponto do trilho e três distâncias (8, 14, 24 m), a física testa se a pista
// tapa a visão de quem está à frente (borda de salto, curva fechada, volta de cima da espiral) e quanto é
// preciso subir. Com rampa, a câmera começa a subir ANTES do ponto difícil, em vez de reagir depois.
const COLS = [8, 14, 24];
let elevPre = null, backMax = null;
function prepararElevacao() {
  const t0 = performance.now();
  elevPre = COLS.map(() => new Float32Array(NA));
  backMax = new Float32Array(NA).fill(99);
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), T = new THREE.Vector3();
  const noFunil = (x) => pista.funis.some((f) => x > f.sIn - 2 && x < livreDe.get(f));
  for (let c = 0; c < COLS.length; c++) {
    const b = COLS[c], alt = limitar(b * 0.5, 4.5, 12), E = elevPre[c];
    for (let i = 0; i < NA; i += 2) {
      const sc = sAm[i], sb = sc + b;
      if (noFunil(sb) || noFunil(sc)) continue;
      const j = Math.min(NA - 1, idxS(sb));
      pontoTrilho(sc, P);
      const y0 = Math.max(yMin[i], Math.min(P.y + alt, yMax[i]));
      P.y = y0;
      const j2 = Math.min(NA - 1, j + 1), tx = EA[j2][0] - EA[j][0], tz = EA[j2][2] - EA[j][2], tl = Math.hypot(tx, tz) || 1;
      const off = Math.max(0, IA[j].w / 2 - 0.9), px = (-tz / tl) * off, pz = (tx / tl) * off;
      const alvos = [Q.set(EA[j][0], chao[j] + 0.55, EA[j][2]), new THREE.Vector3(EA[j][0] + px, chao[j] + 0.55, EA[j][2] + pz), new THREE.Vector3(EA[j][0] - px, chao[j] + 0.55, EA[j][2] - pz)];
      const algumTapado = (de) => alvos.some((a) => tapado(de, a));
      if (!algumTapado(P)) continue;
      let L = SUBIDAS[SUBIDAS.length - 1], resolveu = false;
      for (const h of SUBIDAS) {
        if (y0 + h > yMax[i]) { L = Math.max(0, yMax[i] - y0); break; }
        if (!algumTapado(T.copy(P).addScaledVector(cimaMundo, h))) { L = h; resolveu = true; break; }
      }
      E[i] = L; if (i + 1 < NA) E[i + 1] = L;
      if (!resolveu) backMax[j] = Math.min(backMax[j], c ? COLS[c - 1] : 5.5);
    }
    for (let i = 1; i < NA; i++) E[i] = Math.max(E[i], E[i - 1] - 0.5 * (sAm[i] - sAm[i - 1]));
    for (let i = NA - 2; i >= 0; i--) E[i] = Math.max(E[i], E[i + 1] - 0.8 * (sAm[i + 1] - sAm[i]));
  }
  for (let i = 1; i < NA; i++) backMax[i] = Math.min(backMax[i], backMax[i - 1] + 0.8 * (sAm[i] - sAm[i - 1]));
  for (let i = NA - 2; i >= 0; i--) backMax[i] = Math.min(backMax[i], backMax[i + 1] + 0.8 * (sAm[i + 1] - sAm[i]));
  medidas.msElevacao = Math.round(performance.now() - t0);
}
function elevacao(sc, back) {
  if (!elevPre) return 0;
  const i = idxS(sc);
  if (back <= COLS[0]) return elevPre[0][i];
  for (let c = 1; c < COLS.length; c++) {
    if (back <= COLS[c]) { const t = (back - COLS[c - 1]) / (COLS[c] - COLS[c - 1]); return elevPre[c - 1][i] * (1 - t) + elevPre[c][i] * t; }
  }
  return elevPre[COLS.length - 1][i];
}

// Tripés dos saltos: câmera fixa na beira da pista, de lado para o voo (a tomada clássica de transmissão).
// A posição é escolhida testando a visão da aproximação, da borda, do meio do voo e do pouso.
const tripes = new Map();
function tripeDe(sa) {
  if (tripes.has(sa)) return tripes.get(sa);
  const lip = V(sa.borda), dir = V(sa.dir), perp = V(sa.perp), yP = sa.yPouso;
  const naPista = (ds, dy = 0.5) => { const j = idxS(sa.sLanc + ds); return new THREE.Vector3(EA[j][0], chao[j] + dy, EA[j][2]); };
  const amostras = [naPista(-12), naPista(-4), lip.clone().setY(lip.y + 0.7), lip.clone().addScaledVector(dir, 4).setY((lip.y + yP) / 2 + 1), naPista(8.4), naPista(14.4)];
  let melhor = null;
  for (const lado of [1, -1]) for (const a of [18, 14, 22]) for (const d of [3, 0, 6]) for (const h of [8, 5.5, 11]) {
    const pos = lip.clone().addScaledVector(dir, a).addScaledVector(perp, lado * d).setY(lip.y + h);
    const vis = amostras.filter((x) => !tapado(pos, x, 0.5)).length;
    const nota = vis * 10 - Math.abs(d - 3) * 0.3 - Math.abs(h - 8) * 0.2 - Math.abs(a - 18) * 0.1 - (distGeometria(pos) < 2.5 ? 40 : 0);
    if (!melhor || nota > melhor.nota) melhor = { nota, pos, vis };
  }
  const t = { pos: melhor.pos, ok: melhor.vis >= 5 };
  if (corrida) tripes.set(sa, t);
  return t;
}

// Espiral: entre uma volta e outra há só uns 10 m. Ali a câmera vira perseguição curta por cima da calha
// (como num bobsled, com a volta de cima passando por cima): longe, ela veria a parede interna, não a bolinha.
const ESPIRAL = pista.secoes.find((x) => x.nome === "Espiral");
const pesoEspiral = (x) => (!ESPIRAL ? 0 : Math.min(suaveE((x - ESPIRAL.s0 + 6) / 12), 1 - suaveE((x - ESPIRAL.s1 + 4) / 12)));

const cam = {
  s: 0, vs: { v: 0 }, vFoco: 0, sFocoAnt: null, back: 14, vb: { v: 0 }, alt: 8, va: { v: 0 }, lat: 0, vl: { v: 0 }, pf: 0, vpf: { v: 0 }, funil: null,
  ext: 0, vext: { v: 0 }, extAlvo: 0, avanco: 0, vav: { v: 0 }, avancoAlvo: 0, proxVis: 0, livreHa: 0,
  pos: new THREE.Vector3(), vp: [{ v: 0 }, { v: 0 }, { v: 0 }], olhar: new THREE.Vector3(), vo: [{ v: 0 }, { v: 0 }, { v: 0 }],
  iniciada: false, encaixar: true, ultimoAlvo: null,
};
const alvoSuave = cam.olhar; // ponto olhado (usado pela câmera livre e pelo sol)
const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tC = new THREE.Vector3(), tD = new THREE.Vector3(), tE = new THREE.Vector3();

function aplicarSuave(pos, olhar, dt, tPos = 0.18, tOlhar = 0.24) {
  if (!cam.iniciada) {
    cam.pos.copy(pos); cam.olhar.copy(olhar); cam.iniciada = true;
    cam.vp.forEach((v) => (v.v = 0)); cam.vo.forEach((v) => (v.v = 0));
  }
  const lento = transicao > 0 ? 2.5 : 1;
  amortecerV(cam.pos, pos, cam.vp, tPos * lento, dt);
  amortecerV(cam.olhar, olhar, cam.vo, tOlhar * lento, dt);
  camera.position.copy(cam.pos); camera.up.copy(cimaMundo); camera.lookAt(cam.olhar);
}

// corte com escurecimento (só quando o novo foco está longe demais para deslizar até ele)
let cortando = false;
function corte(acao, escurecer = true) {
  const el = $("corte");
  if (simulando || !el || reduzMovimento || !escurecer) { acao(); return; }
  cortando = true; el.classList.add("on");
  setTimeout(() => { acao(); setTimeout(() => { el.classList.remove("on"); cortando = false; }, 60); }, 240);
}
function saltarPara(s, motivo = "longe") {
  medidas.porMotivo = medidas.porMotivo || {}; medidas.porMotivo[motivo] = (medidas.porMotivo[motivo] || 0) + 1;
  cam.s = s; cam.vs.v = 0; cam.iniciada = false; cam.encaixar = true;
  cam.ext = cam.extAlvo = 0; cam.avanco = cam.avancoAlvo = 0; cam.vext.v = 0; cam.vav.v = 0;
  medidas.cortes++;
}

// Linha de visão (10 vezes por segundo): se a física diz que algo tapa o foco, sobe a câmera o mínimo que
// resolve; se não dá para subir (há pista em cima), chega mais perto. Volta devagar quando fica livre.
const SUBIDAS = [1.5, 3, 5, 8, 12, 17];
const todosTapados = (de, focos) => focos.every((f) => tapado(de, f));
function conferirVisao(alvoPos, focos, dt) {
  cam.proxVis -= dt;
  if (cam.proxVis > 0 || !focos || !focos.length) return;
  cam.proxVis = 0.1;
  const pos = cam.iniciada ? cam.pos : alvoPos, i = idxS(cam.s - cam.back), mag = Math.abs(cam.back);
  const tapaReal = todosTapados(pos, focos), tapaAlvo = todosTapados(alvoPos, focos);
  cam.dbg = (tapaReal ? "R" : "r") + (tapaAlvo ? "A" : "a");
  if (tapaReal && tapaAlvo) {
    cam.livreHa = 0;
    for (const h of SUBIDAS) {
      if (alvoPos.y + h > yMax[i]) { cam.dbg += " teto"; break; }
      if (!todosTapados(tE.copy(alvoPos).addScaledVector(cimaMundo, h), focos)) { cam.extAlvo = Math.min(22, cam.extAlvo + h); cam.dbg += " +" + h; return; }
    }
    cam.dbg += " avanca";
    if (mag - cam.avancoAlvo > 3) cam.avancoAlvo = Math.min(mag - 2, cam.avancoAlvo + 3);
    else cam.extAlvo = Math.min(22, cam.extAlvo + 2);
    return;
  }
  cam.livreHa += 0.1;
  if (cam.livreHa < 1) return;
  if (cam.avancoAlvo > 0) { cam.avancoAlvo = Math.max(0, cam.avancoAlvo - 1.5); cam.livreHa = 0.6; return; }
  if (cam.extAlvo > 0) {
    const desce = Math.min(cam.extAlvo, 1.5);
    if (!todosTapados(tE.copy(alvoPos).addScaledVector(cimaMundo, -desce), focos)) cam.extAlvo -= desce;
    cam.livreHa = 0.6;
  }
}

// alvo: { s, olhar (Vector3), back, alt, lat, peso, focos: [Vector3] }
function cameraTrilho(alvoC, dt) {
  const wEsp = alvoC.tripe ? 0 : pesoEspiral(alvoC.sf ?? alvoC.s);
  if (wEsp > 0 && alvoC.focos && alvoC.sf != null) {
    alvoC = { ...alvoC, s: alvoC.s + (alvoC.sf - alvoC.s) * wEsp, olhar: alvoC.olhar.clone().lerp(alvoC.focos[0], wEsp), peso: (alvoC.peso ?? 0.6) + (0.8 - (alvoC.peso ?? 0.6)) * wEsp };
  }
  cam.ultimoAlvo = alvoC;
  if (cortando) return;
  if (!elevPre && corrida) prepararElevacao();
  // tripé (câmera fixa): entra e sai por corte; parada no lugar, só gira para acompanhar
  if (alvoC.tripe) {
    if (cam.tripe !== alvoC.tripe) { cam.tripe = alvoC.tripe; corte(() => { cam.iniciada = false; medidas.cortes++; medidas.porMotivo = medidas.porMotivo || {}; medidas.porMotivo["tripe"] = (medidas.porMotivo["tripe"] || 0) + 1; }, false); if (cortando) return; }
    cam.s = alvoC.s; cam.vs.v = 0;
    aplicarSuave(alvoC.tripe.pos, alvoC.olhar, dt, 0.18, 0.22);
    return;
  }
  if (cam.tripe) { cam.tripe = null; const s = alvoC.s; corte(() => saltarPara(s, "sai-tripe"), false); if (cortando) return; }
  const longe = alvoC.cortarAlem ?? 45;
  // o foco passaria para trás da câmera (ou, na câmera de frente, para a frente dela)? corta.
  const passa = cam.back >= 0 ? alvoC.s < cam.s - cam.back + 3 : alvoC.s > cam.s - cam.back - 3;
  // virar de "atrás" para "de frente" (ou o contrário) é sempre corte: deslizando, a câmera passaria por cima da bolinha
  const vira = Math.sign(alvoC.back || 1) !== Math.sign(cam.back || 1);
  if (cam.iniciada && (Math.abs(alvoC.s - cam.s) > longe || passa || vira)) { const s = alvoC.s, m = vira ? "vira" : alvoC.s < cam.s ? "re" : "longe"; corte(() => saltarPara(s, m), m !== "vira"); if (cortando) return; }
  if (!cam.iniciada) { cam.s = alvoC.s; cam.vFoco = 0; cam.sFocoAnt = null; }
  // antecipação: soma a velocidade do foco ao alvo da mola, para a câmera não ficar para trás quando a
  // bolinha acelera (na câmera de frente, sem isso a bolinha alcançava a câmera na ladeira)
  if (cam.sFocoAnt != null && Math.abs(alvoC.s - cam.sFocoAnt) < 3) {
    const v = limitar((alvoC.s - cam.sFocoAnt) / Math.max(dt, 1e-3), -5, 40);
    cam.vFoco += (v - cam.vFoco) * Math.min(1, dt * 4);
  }
  cam.sFocoAnt = alvoC.s;
  const tS = transicao > 0 ? 1.0 : 0.5;
  cam.s = amortecer(cam.s, alvoC.s + cam.vFoco * tS, cam.vs, tS, dt, 60);
  cam.ext = amortecer(cam.ext, cam.extAlvo, cam.vext, cam.extAlvo > cam.ext ? 0.25 : 1.4, dt);
  cam.avanco = amortecer(cam.avanco, cam.avancoAlvo, cam.vav, 0.5, dt);
  const wE = pesoEspiral(cam.s), sinal = alvoC.back < 0 ? -1 : 1, b0 = Math.abs(alvoC.back) * zoom;
  const backAlvo = sinal * Math.max(1.2, Math.min(b0 + (Math.min(b0, 8) - b0) * wE, backMax ? backMax[idxS(cam.s)] : 99) - cam.avanco);
  cam.back = cam.encaixar ? backAlvo : amortecer(cam.back, backAlvo, cam.vb, 0.9, dt);
  let sc = cam.s - cam.back;
  // depois de um funil, a câmera nunca recua para debaixo da cuba (nem com o pelotão espalhado)
  const sf = alvoC.sf ?? cam.s, vfA = vistaFunil(cam.s), vfB = vistaFunil(sf);
  const vf = !vfA ? vfB : !vfB ? vfA : vfB.p > vfA.p ? vfB : vfA;
  for (const f of pista.funis) { const sL = livreDe.get(f); if (cam.s > f.sOut && sc < sL && sc > f.sIn - 1) sc = Math.min(cam.s, sL); }
  // câmera de frente: espera na borda do próximo funil (a grua assume dali) e não passa do fim da pista
  if (cam.back < 0) for (const f of pista.funis) if (cam.s < f.sIn && sc > f.sIn - 2) sc = Math.max(cam.s, f.sIn - 2);
  sc = Math.min(sc, sAm[NA - 1] - 2);
  const i = idxS(sc);
  const P = pontoTrilho(sc, tA), P2 = pontoTrilho(sc + 1.2, tB);
  const a0 = alvoC.alt * zoom + inclina * 9;
  let y = P.y + a0 + (6.5 - a0) * wE + (cam.back > 0 ? elevacao(sc, cam.back) : 0) + cam.ext;
  y = Math.max(yMin[i], Math.min(y, yMax[i]));
  cam.alt = cam.encaixar ? y - P.y : amortecer(cam.alt, y - P.y, cam.va, 0.6, dt);
  // na Encruzilhada a câmera vai para cima do caminho em que o foco está (não fica em cima da ilha)
  let latAlvo = alvoC.lat || 0;
  const ilha = pista.ilhas.find((x) => cam.s > x.s0 - 8 && cam.s < x.s1 + 4);
  if (ilha && alvoC.focos && alvoC.focos[0] && !latAlvo) {
    const f0 = alvoC.focos[0], pr = pista.progresso([f0.x, f0.y, f0.z]);
    if (pr && Math.abs(pr.lateral) > 0.6) latAlvo = Math.sign(pr.lateral) * ilha.faixa * (cam.back < 0 ? 1 : 0.85);
  }
  cam.lat = cam.encaixar ? latAlvo : amortecer(cam.lat, latAlvo, cam.vl, 0.9, dt);
  const dirx = P2.x - P.x, dirz = P2.z - P.z, l = Math.hypot(dirx, dirz) || 1;
  const pos = tC.copy(P).addScaledVector(cimaMundo, cam.alt);
  pos.x += (-dirz / l) * cam.lat; pos.z += (dirx / l) * cam.lat;
  // olha um pouco à frente no trilho (na câmera de frente, um pouco para trás), puxado para onde as bolinhas estão
  const olhar = pontoTrilho(cam.s + (cam.back < 0 ? -3 : 4), tD).addScaledVector(cimaMundo, 0.7).lerp(alvoC.olhar, alvoC.peso ?? 0.6);
  if (giro) { const off = pos.clone().sub(olhar).applyAxisAngle(cimaMundo, giro); pos.copy(olhar).add(off); }
  // funil: mistura com a grua e mantém a câmera acima da borda
  if (vf) cam.funil = vf.f;
  const pAlvo = vf ? vf.p : 0;
  cam.pf = cam.encaixar ? pAlvo : amortecer(cam.pf, pAlvo, cam.vpf, 0.6, dt);
  if (cam.funil && cam.pf > 0.001) {
    const g = gruaDe(cam.funil), w = suaveE(cam.pf), sL = livreDe.get(cam.funil);
    let alvoG = g.olhar;
    if (cam.s > cam.funil.sOut) {
      const u = suaveE((cam.s - cam.funil.sOut) / Math.max(1, sL - cam.funil.sOut));
      alvoG = tE.copy(g.olhar).lerp(pontoTrilho(sL + 3, new THREE.Vector3()).addScaledVector(cimaMundo, 0.5), u * 0.8);
    }
    pos.lerp(g.pos, w); olhar.lerp(alvoG, w * 0.85);
    sobreFunil(pos, cam.funil);
  }
  cam.encaixar = false;
  if (cam.pf < 0.02) conferirVisao(pos, alvoC.focos || [alvoC.olhar], dt);
  else { cam.extAlvo = 0; cam.avancoAlvo = 0; cam.dbg = "grua"; }
  aplicarSuave(pos, olhar, dt);
}

// ---------- quem acompanhar ----------
const media = (bolas) => { const v = new THREE.Vector3(); bolas.forEach((b) => v.add(posDe(b))); return v.multiplyScalar(1 / Math.max(1, bolas.length)); };
const posDe = (b) => { const t = b.body.translation(); return new THREE.Vector3(t.x, t.y, t.z); };
function ativosOrdenados() { return corrida.classificacao().filter((b) => !b.chegou); }
// pelotão com pesos suaves (quem está a até 18 m do líder conta inteiro; de 18 a 34 m vai sumindo):
// ninguém entra ou sai do enquadramento de repente, então o ponto olhado não dá saltos
function alvoPelotao() {
  const ativos = ativosOrdenados(), lista = ativos.length ? ativos : corrida.bolas.slice();
  const s0 = lista[0].s, p = new THREE.Vector3();
  let sw = 0, ss = 0, sMin = s0;
  for (const b of lista) {
    const g = s0 - b.s, w = g < 18 ? 1 : 1 - suaveE((g - 18) / 16);
    if (w <= 0) continue;
    sw += w; ss += b.s * w; p.addScaledVector(posDe(b), w); sMin = Math.min(sMin, b.s + (1 - w) * g);
  }
  const sm = ss / sw; p.multiplyScalar(1 / sw);
  const lider = posDe(lista[0]);
  let lat = 0;
  for (const b of lista) if (s0 - b.s < 26) lat = Math.max(lat, Math.hypot(posDe(b).x - p.x, posDe(b).z - p.z) - Math.abs(b.s - sm));
  const back = limitar(Math.max((s0 - sMin) * 0.7 + 12, lat * 1.5 + 8), 12, 30);
  return { s: sm + 0.3 * (s0 - sm), sf: s0, olhar: p.lerp(lider, 0.25), back, alt: limitar(back * 0.6, 5.5, 14), lat: 0, peso: 0.55, focos: [lider], bolas: [lista[0]] };
}
function alvoBola(b, perto = false) {
  const p = posDe(b);
  return { s: b.s, sf: b.s, olhar: p, back: perto ? 11 : 12.5, alt: perto ? 6.5 : 7.5, lat: 0, peso: 0.7, focos: [p], bolas: [b] };
}
// De frente: a câmera vai uns 14–19 m À FRENTE do líder, um pouco acima, olhando para trás; o quadro mostra o
// líder e quem vem atrás dele (perseguidores com peso suave até 26 m, para ninguém entrar ou sair de repente).
function alvoFrente(lid) {
  const pl = posDe(lid), p = pl.clone(), focos = [pl], bolas = [lid];
  let sw = 1, ultimo = 0;
  for (const x of ativosOrdenados()) {
    const g = lid.s - x.s;
    if (x === lid || g < 0 || g > 26) continue;
    const w = 0.7 * (1 - suaveE((g - 10) / 16));
    if (w <= 0) continue;
    p.addScaledVector(posDe(x), w); sw += w; ultimo = Math.max(ultimo, g * w / 0.7);
    if (focos.length < 3) { focos.push(posDe(x)); bolas.push(x); }
  }
  p.multiplyScalar(1 / sw);
  const D = limitar(14 + ultimo * 0.25, 14, 19);
  return { s: lid.s, sf: lid.s, olhar: p, back: -D, alt: limitar(D * 0.5, 7, 9.5), lat: 0, peso: 0.85, focos, bolas };
}
// líder "grudento": só troca quando o outro abre 1,5 m (senão a câmera fica pulando entre duas bolinhas coladas)
function liderEstavel() {
  const cl = corrida.classificacao(), novo = cl.find((x) => !x.chegou) || cl[0], atual = corrida.bolas.find((x) => x.time.id === cam.lider);
  const b = atual && !atual.chegou && novo.s - atual.s < 1.5 ? atual : novo;
  cam.lider = b.time.id;
  return b;
}
function legendaModo() {
  if (!corrida) return null;
  if (modoCam === "panorama") return "Panorama da pista";
  if (modoCam === "livre") return "Câmera livre";
  const cl = corrida.classificacao(), lid = cl.find((x) => !x.chegou) || cl[0];
  if (modoCam === "pelotao") return "Pelotão " + naSecao(lid.s);
  if (modoCam === "time") { const b = corrida.bolas.find((x) => x.time.id === meuTime); return b ? "Meu time · " + b.time.nome : null; }
  const b = corrida.bolas.find((x) => x.time.id === cam.lider) || lid;
  return (modoCam === "frente" ? "De frente · " : "Líder · ") + b.time.nome;
}
function alvoPar(par) {
  const vivos = par.filter((b) => !b.chegou), l = vivos.length ? vivos : par;
  const m = media(l), abre = l.length > 1 ? posDe(l[0]).distanceTo(posDe(l[1])) : 0, back = limitar(abre * 1.3 + 9, 11, 18);
  const D = limitar(back + 3, 14, 19);
  return { s: Math.max(...l.map((b) => b.s)), olhar: m, back: -D, alt: limitar(D * 0.5, 7, 9.5), lat: 0, peso: 0.85, focos: l.map(posDe), bolas: l };
}
// tomada lateral: só em trecho aberto e quase reto, e do lado em que a física diz que nada tapa
function poseLateral(b, lado) {
  const i = idxS(b.s), P = pontoTrilho(b.s + 1.5, new THREE.Vector3()), P2 = pontoTrilho(b.s + 2.7, new THREE.Vector3());
  const dx = P2.x - P.x, dz = P2.z - P.z, l = Math.hypot(dx, dz) || 1, lat = lado * (IA[i].w / 2 + 5.5);
  return P.addScaledVector(cimaMundo, IA[i].parede + 5.5).add(new THREE.Vector3((-dz / l) * lat, 0, (dx / l) * lat));
}
function ladoLateral(b) {
  const i = idxS(b.s);
  if (Math.abs(IA[i].k) > 0.03 || teto[i] < 14 || vistaFunil(b.s) || pista.saltos.some((sa) => b.s > sa.sLanc - 12 && b.s < sa.sLanc + 22)) return 0;
  const foco = posDe(b);
  for (const lado of diretor.ladoPref > 0 ? [1, -1] : [-1, 1]) {
    const pos = poseLateral(b, lado);
    if (!tapado(pos, foco) && distGeometria(pos) > 2.2) return lado;
  }
  return 0;
}
function alvoLateral(b, lado) {
  const p = posDe(b), i = idxS(b.s);
  return { s: b.s + 1.5, olhar: p, back: 2, alt: IA[i].parede + 5.5, lat: lado * (IA[i].w / 2 + 5.5), peso: 0.85, focos: [p], bolas: [b] };
}

// ---------- Diretor: escolhe QUEM acompanhar; a câmera desliza até lá (ou corta, se for longe) ----------
const legendaEl = $("legenda");
const diretor = { tomada: null, desde: -99, proxTeste: 0, alterna: false, ladoPref: 1 };
// "no Redemoinho", "na Espiral", "nos Martelos"…
const ARTIGO = { Redemoinho: "no", Trampolim: "no", Salto: "no", "Salto final": "no", Pouso: "no", "Pouso final": "no", Ziguezague: "no", Ralo: "no", Pachinko: "no", "Buraco Negro": "no", Voo: "no", Martelos: "nos", Moinhos: "nos", Pistões: "nos", Rebatedores: "nos", Hélices: "nas", Cortinas: "nas", Curvas: "nas" };
const naSecao = (s) => { const n = secaoDe(s); return (ARTIGO[n] || "na") + " " + n; };
function legenda(txt) {
  if (!legendaEl || simulando) return;
  if (!txt) { legendaEl.hidden = true; legendaEl.dataset.txt = ""; return; }
  if (legendaEl.dataset.txt !== txt) {
    legendaEl.dataset.txt = txt; legendaEl.innerHTML = "<b>" + txt + "</b>"; legendaEl.hidden = false;
    legendaEl.classList.remove("in"); void legendaEl.offsetWidth; legendaEl.classList.add("in");
  }
}
function candidatosTomada() {
  const cl = corrida.classificacao(), ativos = cl.filter((b) => !b.chegou), lid = ativos[0], est = corrida.estado, c = [];
  if (!est.largou || est.t - est.tLargada < 6) {
    c.push({ id: "largada", nota: 200, txt: est.largou ? "Portão aberto: ladeira abaixo!" : "Largada: 20 escudos lado a lado",
      alvo: () => { const m = media(corrida.bolas); return est.largou ? { ...alvoPelotao(), olhar: m, back: 20, alt: 11, focos: [m] } : { s: pista.sPortao - 1, olhar: m, back: 20, alt: 11, lat: 0, peso: 0.5, focos: [m] }; } });
    return c;
  }
  const ev1 = est.eventos.find((e) => e.tipo === "chegada" && e.lugar === 1);
  if (ev1 && est.t - ev1.t < 4) { const vb = corrida.bolas.find((b) => b.time.id === ev1.id); c.push({ id: "vencedor", nota: 150, txt: vb.time.nome + " vence a corrida!", alvo: () => alvoBola(vb) }); }
  if (lid && pista.chegada.s - lid.s < 45) c.push({ id: "chegada", nota: 100, txt: "Reta final · " + lid.time.nome + " na frente", alvo: () => alvoFrente(liderEstavel()) });
  for (const f of pista.funis) {
    const dentro = ativos.filter((b) => b.s >= f.sIn && b.s < f.sOut);
    const cf = f.rotor && (corrida.centrifugas || []).find((x) => x.f === f);
    let nota = dentro.length >= 3 ? 58 + dentro.length * 2 : 0, txt = f.nome + " · " + dentro.length + " bolinhas girando";
    if (cf && dentro.length) {
      if (cf.fase === "freia" || cf.fase === "parada") { nota = 100; txt = f.nome + " freia: " + dentro.length + (dentro.length > 1 ? " bolinhas correm" : " bolinha corre") + " para o ralo"; }
      else if (lid && dentro.includes(lid)) { nota = Math.max(nota, 62); txt = lid.time.nome + " preso na " + f.nome + " · o pelotão vem aí"; }
    }
    if (nota) c.push({ id: "funil-" + f.nome, nota, txt,
      alvo: () => {
        const d = corrida.bolas.filter((b) => !b.chegou && b.s >= f.sIn - 2 && b.s < f.sOut);
        const dd = d.filter((b) => b.s >= f.sIn);
        return d.length ? { s: d.reduce((a, b) => a + b.s, 0) / d.length, olhar: media(d), back: 10, alt: 6, lat: 0, peso: 0.6, focos: (dd.length ? dd : d).slice(0, 3).map(posDe), bolas: (dd.length ? dd : d).slice(0, 3), cortarAlem: 16 } : alvoPelotao();
      } });
  }
  for (const sa of pista.saltos) {
    const tp = tripeDe(sa);
    if (!tp.ok) continue;
    const perto = (b) => b.s > sa.sLanc - 16 && b.s < sa.sLanc + 12;
    const voando = ativos.filter(perto);
    if (!voando.length) continue;
    const lidPula = perto(lid);
    c.push({ id: "salto-" + sa.nome, nota: lidPula ? 100 : 40 + voando.length * 4, txt: (lidPula ? lid.time.nome + " voa " : "Voo ") + naSecao(sa.sLanc - 1),
      alvo: () => {
        // ponto olhado: média ponderada de quem está no lance (peso some nas pontas da janela: sem saltos)
        const p = new THREE.Vector3(), fs = [], bs = []; let sw = 0, ss = 0;
        for (const b of corrida.bolas) {
          if (b.chegou) continue;
          const w = 1 - Math.abs(b.s - (sa.sLanc + 1)) / 15;
          if (w <= 0) continue;
          const q = posDe(b);
          p.addScaledVector(q, w); sw += w; ss += b.s * w; fs.push(q); if (w > 0.5 && bs.length < 3) bs.push(b);
        }
        if (!sw) return { ...alvoPelotao(), tripe: null };
        p.multiplyScalar(1 / sw);
        return { s: ss / sw, olhar: p, back: 9, alt: 5, lat: 0, peso: 1, focos: fs, bolas: bs, tripe: tp };
      } });
  }
  if (ativos.length >= 2 && ativos[0].s - ativos[1].s < 1.5) { const par = [ativos[0], ativos[1]]; c.push({ id: "ponta-" + par[0].time.id + par[1].time.id, nota: 55, txt: "Briga pela ponta: " + par[0].time.nome + " × " + par[1].time.nome, alvo: () => alvoPar(par) }); }
  const n = cl.length;
  if (n >= 17 && !cl[n - 5].chegou && !cl[n - 4].chegou && cl[n - 5].s - cl[n - 4].s < 1.8) { const par = [cl[n - 5], cl[n - 4]]; c.push({ id: "z4-" + par[0].time.id + par[1].time.id, nota: 50, txt: "Briga contra o Z4: " + par[0].time.nome + " × " + par[1].time.nome, alvo: () => alvoPar(par) }); }
  if (lid) {
    c.push({ id: "frente", nota: 23, txt: lid.time.nome + " puxa a fila " + naSecao(lid.s), alvo: () => alvoFrente(liderEstavel()) });
    c.push({ id: "pelotao", nota: diretor.alterna ? 20 : 22, txt: "Pelotão " + naSecao(lid.s), alvo: () => alvoPelotao() });
    c.push({ id: "lider", nota: diretor.alterna ? 22 : 20, txt: lid.time.nome + " lidera " + naSecao(lid.s), alvo: () => alvoBola(ativosOrdenados()[0] || lid) });
    const lado = ladoLateral(lid);
    if (lado) c.push({ id: "lateral" + lado, nota: 19, txt: lid.time.nome + " " + naSecao(lid.s), alvo: () => alvoLateral(ativosOrdenados()[0] || lid, lado) });
  } else {
    c.push({ id: "fim", nota: 10, txt: "Corrida encerrada", alvo: () => ({ s: pista.chegada.s + 10, olhar: V(pista.chegada.pos), back: 22, alt: 12, lat: 0, peso: 0.4 }) });
  }
  return c.sort((a, b) => b.nota - a.nota);
}
function cameraDiretor(dt) {
  const t = relogioCam;
  if (t >= diretor.proxTeste || !diretor.tomada) {
    diretor.proxTeste = t + 0.5;
    const cands = candidatosTomada(), melhor = cands[0], atual = diretor.tomada, idade = t - diretor.desde;
    const aindaVale = atual && cands.find((c) => c.id === atual.id);
    let escolha = null;
    if (!atual || (!aindaVale && idade > 1.5)) escolha = melhor;
    else if (melhor && melhor.id !== atual.id && melhor.nota >= 100 && idade > 1.5 && !(aindaVale && aindaVale.nota >= melhor.nota)) escolha = melhor;
    else if (melhor && melhor.id !== atual.id && melhor.nota > (aindaVale ? aindaVale.nota : 0) + 5 && idade > 6) escolha = melhor;
    else if (idade > 16 && cands.length > 1) { diretor.alterna = !diretor.alterna; diretor.ladoPref = -diretor.ladoPref; escolha = cands.find((c) => c.id !== atual.id) || melhor; }
    if (escolha && (!atual || escolha.id !== atual.id)) { diretor.tomada = escolha; diretor.desde = t; transicao = 1.4; }
    else if (aindaVale) diretor.tomada = aindaVale;
    if (!diretor.tomada) diretor.tomada = melhor;
  }
  legenda(diretor.tomada.txt);
  cameraTrilho(diretor.tomada.alvo(), dt);
}

function atualizarCamera(dt) {
  relogioCam += dt;
  if (transicao > 0) transicao -= dt;
  if (modoCam !== "diretor") legenda(legendaModo());
  if (modoCam === "diretor") return cameraDiretor(dt);
  if (modoCam === "livre") {
    const vel = (teclas.has("shift") ? 60 : 18) * dt;
    const frente = new THREE.Vector3(-Math.cos(livre.az), 0, -Math.sin(livre.az)), direita = new THREE.Vector3(Math.sin(livre.az), 0, -Math.cos(livre.az));
    if (teclas.has("w")) livre.alvo.addScaledVector(frente, vel);
    if (teclas.has("s")) livre.alvo.addScaledVector(frente, -vel);
    if (teclas.has("d")) livre.alvo.addScaledVector(direita, -vel);
    if (teclas.has("a")) livre.alvo.addScaledVector(direita, vel);
    if (teclas.has("e")) livre.alvo.y += vel;
    if (teclas.has("q")) livre.alvo.y -= vel;
    const pos = livre.alvo.clone().add(new THREE.Vector3(Math.cos(livre.el) * Math.cos(livre.az), Math.sin(livre.el), Math.cos(livre.el) * Math.sin(livre.az)).multiplyScalar(livre.dist));
    aplicarSuave(pos, livre.alvo, dt, 0.08, 0.08);
    return;
  }
  if (modoCam === "panorama") {
    anguloPanorama += dt * 0.04;
    const esfera = tamPista.length() / 2, dist = (esfera / Math.sin((camera.fov * Math.PI) / 360)) * 0.95 * zoom;
    const el = 0.42 + inclina * 0.6, az = anguloPanorama + giro;
    aplicarSuave(centroPista.clone().add(new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).multiplyScalar(dist)), centroPista, dt, 0.9, 0.9);
    return;
  }
  if (modoCam === "lider" || modoCam === "time" || modoCam === "frente") {
    const est = corrida.estado;
    if (!est.largou || est.t - est.tLargada < 5) {
      const m = media(corrida.bolas);
      cameraTrilho({ s: est.largou ? alvoPelotao().s : pista.sPortao - 1, olhar: m, back: 20, alt: 11, lat: 0, peso: 0.5, focos: [m] }, dt);
      return;
    }
    const b = modoCam === "time" ? corrida.bolas.find((x) => x.time.id === meuTime) || corrida.classificacao()[0] : liderEstavel();
    cameraTrilho(modoCam === "frente" ? alvoFrente(b) : alvoBola(b, true), dt);
    return;
  }
  cameraTrilho(alvoPelotao(), dt);
}

// ---------- medição (testes): roda a corrida inteira sem desenhar e mede o que a câmera mostrou ----------
// Quadro "oculto": a física diz que há geometria entre a câmera e o foco. "Fora": o foco saiu do quadro.
async function medirCamera({ semente = 11, dt = 1 / 30, limite = 700, modo = "diretor", novo = true, ate = Infinity } = {}) {
  simulando = true;
  try {
    if (novo) {
      if (corrida) { try { corrida.world.free(); } catch (e) { /* ok */ } }
      corrida = criarCorrida(RAPIER, pista, TIMES, { semente });
      gruas.clear(); tripes.clear(); elevPre = null; cam.tripe = null; medidas.porMotivo = {};
      diretor.tomada = null; diretor.proxTeste = 0; diretor.desde = -99;
      cam.iniciada = false; cam.encaixar = true; relogioCam = 0; transicao = 0; giro = 0; inclina = 0; zoom = 1;
      eventoLido = 0; ultimaOrdem = {}; liderAnterior = null; $("feed").innerHTML = ""; $("resultado").hidden = true;
      malhaPortao.visible = false;
    }
    modoCam = modo;
    const porQuadro = Math.max(1, Math.round(dt / PASSO));
    const ndc = new THREE.Vector3(), f = new THREE.Vector3(), fAnt = new THREE.Vector3(), pAnt = new THREE.Vector3();
    const R = { quadros: 0, ocultos: 0, fora: 0, colado: 0, cortes: 0, angs: [], vels: [], porSecao: {}, piores: [], tomadas: {}, giros: [], sobCuba: 0, dbgOc: {} };
    let ruimDesde = null, ruimInfo = null, primeiro = true;
    for (let q = 0; q * dt < limite; q++) {
      if (!corrida.estado.largou && q >= 30) corrida.abrirPortao();
      if (corrida.estado.t >= ate) break;
      for (let k = 0; k < porQuadro; k++) corrida.passo();
      const c0 = medidas.cortes;
      atualizarCamera(dt);
      camera.updateMatrixWorld();
      if (!corrida.estado.largou) continue;
      const cortou = medidas.cortes !== c0;
      if (cortou) R.cortes++;
      camera.getWorldDirection(f);
      if (!primeiro && !cortou) {
        const ang = (fAnt.angleTo(f) * 180) / Math.PI / dt;
        R.angs.push(ang); R.vels.push(camera.position.distanceTo(pAnt) / dt);
        if (ang > 90) R.giros.push({ t: +(q * dt).toFixed(1), ang: Math.round(ang), sec: secaoDe(cam.s), tom: diretor.tomada ? diretor.tomada.id : modo, pf: +cam.pf.toFixed(2), back: +cam.back.toFixed(1), ext: +cam.ext.toFixed(1), d: +camera.position.distanceTo(cam.olhar).toFixed(1) });
      }
      primeiro = false; fAnt.copy(f); pAnt.copy(camera.position);
      const a = cam.ultimoAlvo, foco = a && (a.focos ? a.focos[0] : a.olhar);
      if (!foco) continue;
      R.quadros++;
      const tom = modo === "diretor" && diretor.tomada ? diretor.tomada.id.replace(/-.*/, "") : modo;
      R.tomadas[tom] = (R.tomadas[tom] || 0) + 1;
      const sec = secaoDe(cam.s), S = (R.porSecao[sec] = R.porSecao[sec] || { q: 0, ocultos: 0, fora: 0 });
      S.q++;
      const fora = (a.focos || [foco]).every((x) => { ndc.copy(x).project(camera); return Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1 || ndc.z > 1; });
      const sobCuba = pista.funis.some((fu) => cam.s > fu.sOut - 1 && cam.s < livreDe.get(fu));
      if (sobCuba) { R.sobCuba++; continue; }
      const oculto = (a.focos || [foco]).every((x) => tapado(camera.position, x, 0.6));
      if (distGeometria(camera.position) < 0.5) R.colado++;
      if (fora) { R.fora++; S.fora++; }
      if (oculto) { R.ocultos++; S.ocultos++; const k = (cam.dbg || "-").split(" ")[0] + (cam.extAlvo > 0 ? "+ext" : "") + (cam.avancoAlvo > 0 ? "+av" : ""); R.dbgOc[k] = (R.dbgOc[k] || 0) + 1; }
      const t = q * dt;
      if (fora || oculto) { if (ruimDesde == null) { ruimDesde = t; ruimInfo = { sec, tom, oculto, fora, tapa: oculto ? oQueTapa(camera.position, foco) : null, alt: +(camera.position.y - foco.y).toFixed(1), back: +cam.back.toFixed(1), ext: +cam.ext.toFixed(1), extA: +cam.extAlvo.toFixed(1), av: +cam.avancoAlvo.toFixed(1), dbg: cam.dbg, pf: +cam.pf.toFixed(2), folgaTeto: +(yMax[idxS(cam.s - cam.back)] - camera.position.y).toFixed(1), bMax: backMax ? +backMax[idxS(cam.s)].toFixed(1) : null }; } }
      else if (ruimDesde != null) { if (t - ruimDesde > 0.3) R.piores.push({ t: +ruimDesde.toFixed(1), dur: +(t - ruimDesde).toFixed(1), ...ruimInfo }); ruimDesde = null; }
      if (corrida.estado.encerrada) break;
      if (q % 150 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const pct = (x) => +((100 * x) / Math.max(1, R.quadros)).toFixed(2);
    const q = (arr, p) => { const s = arr.slice().sort((x, y) => x - y); return +(s[Math.min(s.length - 1, Math.floor(p * s.length))] || 0).toFixed(1); };
    return {
      dbgOc: R.dbgOc, cortesPor: medidas.porMotivo, quadros: R.quadros, sobCuba: R.sobCuba, ocultoPct: pct(R.ocultos), foraPct: pct(R.fora), coladoPct: pct(R.colado), cortes: R.cortes,
      angGrausPorSeg: { p50: q(R.angs, 0.5), p95: q(R.angs, 0.95), p99: q(R.angs, 0.99), max: q(R.angs, 1) },
      velMetrosPorSeg: { p50: q(R.vels, 0.5), p95: q(R.vels, 0.95), max: q(R.vels, 1) },
      tomadas: R.tomadas,
      secoesRuins: Object.entries(R.porSecao).map(([k, v]) => ({ k, q: v.q, oc: +((100 * v.ocultos) / v.q).toFixed(1), fo: +((100 * v.fora) / v.q).toFixed(1) })).filter((x) => x.oc + x.fo > 2),
      piores: R.piores.sort((x, y) => y.dur - x.dur).slice(0, 14),
      giros: R.giros.sort((x, y) => y.ang - x.ang).slice(0, 12), msElevacao: medidas.msElevacao,
      t: corrida.estado.t,
    };
  } finally { simulando = false; rodando = true; acumulado = 0; ultimo = performance.now(); }
}

// ---------- laço principal ----------
let ultimo = performance.now(), ultimaTabela = 0;
const qTmp = new THREE.Quaternion();
function quadroAnimacao(agora) {
  const dt = Math.min(0.05, (agora - ultimo) / 1000); ultimo = agora;
  if (simulando) { requestAnimationFrame(quadroAnimacao); return; } // medição em andamento: não desenha
  if (corrida && rodando && velocidade > 0) {
    acumulado += dt * velocidade;
    let n = 0;
    while (acumulado >= PASSO && n < 60) { corrida.passo(); acumulado -= PASSO; n++; }
    if (n >= 60) acumulado = 0;
  }
  if (corrida) {
    // quem ganha etiqueta: as bolinhas da tomada atual, o líder e o meu time
    destaque.clear();
    if (meuTime) destaque.add(meuTime);
    const lidAtivo = corrida.classificacao().find((x) => !x.chegou);
    if (lidAtivo && corrida.estado.largou) destaque.add(lidAtivo.time.id);
    if (cam.ultimoAlvo && cam.ultimoAlvo.bolas && modoCam !== "panorama" && modoCam !== "livre") cam.ultimoAlvo.bolas.forEach((x) => destaque.add(x.time.id));
    for (const b of corrida.bolas) {
      const m = malhasBolas[b.time.id]; if (!m) continue;
      const t = b.body.translation(), r = b.body.rotation();
      m.position.set(t.x, t.y, t.z); m.quaternion.set(r.x, r.y, r.z, r.w);
      const sp = etiquetas[b.time.id];
      const op = (sp.userData.op += ((destaque.has(b.time.id) ? 1 : 0) - sp.userData.op) * Math.min(1, dt * 6));
      sp.visible = op > 0.02;
      if (!sp.visible) continue;
      const longe = camera.position.distanceTo(m.position);
      const escala = Math.max(b.time.id === meuTime ? 1.25 : 0.85, Math.min(4.5, longe / 26));
      sp.position.set(t.x, t.y + 0.95 * Math.max(1, escala * 0.8), t.z);
      sp.scale.set(1.15 * escala, 0.43 * escala, 1);
      sp.material.opacity = op;
    }
    corrida.helices.forEach(({ body }, k) => { const t = body.translation(), r = body.rotation(); malhasHelices[k].position.set(t.x, t.y, t.z); malhasHelices[k].quaternion.set(r.x, r.y, r.z, r.w); });
    corrida.pistoes.forEach(({ body }, k) => { const t = body.translation(), r = body.rotation(); malhasPistoes[k].position.set(t.x, t.y, t.z); malhasPistoes[k].quaternion.set(r.x, r.y, r.z, r.w); });
    const sinc = (lista, malhas) => lista.forEach(({ body }, k) => { const t = body.translation(), r = body.rotation(); malhas[k].position.set(t.x, t.y, t.z); malhas[k].quaternion.set(r.x, r.y, r.z, r.w); });
    sinc(corrida.martelos, malhasMartelos); sinc(corrida.estacas, malhasEstacas); sinc(corrida.moinhos, malhasMoinhos); sinc(corrida.cortinas, malhasCortinas);
    sinc(corrida.flipers || [], malhasFlipers);
    (corrida.centrifugas || []).forEach((c, k) => { const r = c.body.rotation(); if (malhasRotores[k]) malhasRotores[k].quaternion.set(r.x, r.y, r.z, r.w); });
    if (portaoDescendo > 0 && malhaPortao.visible) {
      portaoDescendo += dt;
      const q = pista.quadro(pista.sPortao);
      malhaPortao.position.copy(V(pista.portao.pos)).addScaledVector(V(q.N), -portaoDescendo * 6);
      if (portaoDescendo > 0.45) malhaPortao.visible = false;
    }
    atualizarCamera(dt);
    // o sol acompanha o que a câmera olha (sombras nítidas onde importa)
    sol.target.position.copy(alvoSuave);
    sol.position.copy(alvoSuave).add(new THREE.Vector3(30, 70, 22));
    scene.fog.far = modoCam === "panorama" || (modoCam === "livre" && livre.dist > 150) ? 4000 : 620;
    if (agora - ultimaTabela > 160) {
      atualizarTabela(); lerEventos(); ultimaTabela = agora;
      const st = $("race-status"), ao = corrida.estado.largou && !corrida.estado.encerrada;
      st.className = "board-status" + (ao ? " is-live" : "");
      const tempo = corrida.estado.largou ? corrida.estado.t - corrida.estado.tLargada : 0;
      st.querySelector(".when").textContent = ao ? "Ao vivo · " + fmtRelogio(tempo) + (velocidade > 1 ? " · " + velocidade + "×" : velocidade === 0 ? " · pausa" : "") : corrida.estado.encerrada ? "Corrida encerrada" : "Queda Livre 2027";
      $("relogio").textContent = fmtRelogio(tempo);
    }
  }
  renderer.render(scene, camera);
  requestAnimationFrame(quadroAnimacao);
}

// ---------- partida ----------
(async function iniciar() {
  try {
    await Promise.all([RAPIER.init(), document.fonts.load('900 64px "Big Shoulders Display"'), document.fonts.load('700 16px "Barlow Condensed"')]);
    redimensionar();
    montarPista(); montarMoveis(); montarTabela();
    await montarBolas();
    window.__corridaOk = true;
    $("carregando").hidden = true;
    if (TOQUE) { const d = $("dica-toque"); d.hidden = false; d.addEventListener("click", () => { d.hidden = true; }); setTimeout(() => { d.hidden = true; }, 7000); }
    novaCorrida();
    requestAnimationFrame(quadroAnimacao);
  } catch (e) {
    console.error(e);
    $("carregando").innerHTML = "<p>Não deu para montar a corrida: " + String(e.message || e) + "</p>";
  }
})();

// modo de teste no console
window.VCCorrida = { get corrida() { return corrida; }, pista, camera: trocarCamera, velocidade: (v) => { velocidade = v; }, medirCamera };
