/* Queda Livre 2027 — renderização (three.js), câmera, classificação ao vivo e narração. */
import * as THREE from "../../vendor/three/three.module.js";
import RAPIER from "../../vendor/rapier/rapier.mjs";
import { construirPista, RAIO_BOLA } from "./pista.js";
import { criarCorrida, PASSO } from "./fisica.js";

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

  // funis: cone com faixas em espiral, borda com aba, tubo e quatro pernas
  const matFunil = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05 });
  for (const f of pista.funis) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(f.desenho.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(f.desenho.cor, 3));
    g.setIndex(f.desenho.idx); g.computeVertexNormals();
    const mf = new THREE.Mesh(g, matFunil); mf.castShadow = true; mf.receiveShadow = true; scene.add(mf);
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2, x = f.centro[0] + Math.cos(a) * f.Rr * 0.92, z = f.centro[2] + Math.sin(a) * f.Rr * 0.92;
      const yTopo = f.prof(f.Rr * 0.92) - 0.35, h = yTopo - yChao;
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

  // placas com o nome de cada trecho
  pista.secoes.forEach((sec, k) => {
    if (k === 0 || sec.s1 - sec.s0 < 5) return;
    const q = pista.quadro(sec.s0 + 3);
    const lado2 = k % 2 ? 1 : -1;
    const tex = texturaPlaca(sec.nome, { borda: "#FFB300" });
    const placa = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.6 }));
    const pos = V(q.C).addScaledVector(V(q.R), lado2 * (q.w / 2 + 2.2)).addScaledVector(V(q.N), 3.4 + q.off);
    placa.position.copy(pos);
    placa.lookAt(pos.clone().sub(V(q.T)));
    scene.add(placa);
    const poste = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.4, 0.22), torreMat);
    poste.position.copy(pos).addScaledVector(V(q.N), -1.9); poste.quaternion.copy(placa.quaternion);
    scene.add(poste);
  });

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
let malhasHelices = [], malhasPistoes = [], malhasMartelos = [], malhasEstacas = [], malhasMoinhos = [], malhasCortinas = [], malhaPortao = null, portaoDescendo = 0;
function montarMoveis() {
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
const malhasBolas = {}, etiquetas = {};
async function montarBolas() {
  await Promise.all(TIMES.map(async (t) => {
    const mat = new THREE.MeshPhysicalMaterial({ map: await texturaBola(t), roughness: 0.26, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.08 });
    const m = new THREE.Mesh(geoBola, mat);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m); malhasBolas[t.id] = m;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texturaPlaca(t.sigla, { w: 192, h: 72, fundo: "#F4F4EE", tinta: "#0A1F17" }), depthWrite: false }));
    sp.scale.set(1.15, 0.43, 1); sp.renderOrder = 5; scene.add(sp); etiquetas[t.id] = sp;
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
  corrida = criarCorrida(RAPIER, pista, TIMES, { semente: (Date.now() % 100000) + 1 });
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
    else if (liderDesde && agora - liderDesde > 1.5) { narrar(`<b>${lider.time.nome}</b> ${fem(lider.time) ? "assume" : "assume"} a ponta na ${secaoDe(lider.s)}.`); liderDesde = 0; }
  }
  $("trecho").textContent = corrida.estado.largou ? (lider.chegou ? "Chegada" : "Líder: " + secaoDe(lider.s)) : "Na largada";
}
function narrar(html) {
  const f = $("feed"), p = document.createElement("p");
  p.innerHTML = html; f.prepend(p);
  while (f.children.length > 3) f.lastElementChild.remove();
}
function lerEventos() {
  const ev = corrida.estado.eventos;
  for (; eventoLido < ev.length; eventoLido++) {
    const e = ev[eventoLido];
    if (e.tipo === "chegada") {
      const t = porId[e.id];
      if (e.lugar === 1) narrar(`<b>${t.nome}</b> cruza a linha: ${fem(t) ? "campeã" : "campeão"} de 2027!`);
      else if (e.lugar > TIMES.length - 4) narrar(`<b>${t.nome}</b> chega em ${e.lugar}º e cai para a Série B.`);
      else if (e.lugar <= 4) narrar(`<b>${t.nome}</b> chega em ${e.lugar}º.`);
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
  if (m !== modoCam) transicao = 0.9;
  modoCam = m;
  const cs = $("cam-sel"); if (cs && cs.value !== m) cs.value = m;
  document.querySelectorAll("[data-cam]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cam === m)));
}
document.querySelectorAll("[data-cam]").forEach((b) => b.addEventListener("click", () => trocarCamera(b.dataset.cam)));
const barra = $("controles"), btnControles = $("btn-controles");
let fecharBarra = null;
function abrirControles(abrir) {
  barra.classList.toggle("aberto", abrir);
  btnControles.setAttribute("aria-expanded", String(abrir));
  btnControles.setAttribute("aria-label", abrir ? "Esconder controles" : "Mostrar controles");
  clearTimeout(fecharBarra);
  if (abrir) fecharBarra = setTimeout(() => abrirControles(false), 6000);
}
btnControles.addEventListener("click", () => abrirControles(!barra.classList.contains("aberto")));
["change", "click", "focusin"].forEach((ev) => barra.addEventListener(ev, () => { if (barra.classList.contains("aberto")) abrirControles(true); }));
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

// ---------- câmera ----------
const alvo = new THREE.Vector3(), alvoSuave = new THREE.Vector3(), posSuave = new THREE.Vector3();
let camIniciada = false, anguloPanorama = 0, candAtual = 0, testeOclusao = 0, cortar = false, transicao = 0;
// Algum outro trecho da pista fica entre a câmera e o alvo? Teste barato pelos pontos do eixo,
// na base local de cada amostra (a calha é larga e baixa: largura/2 de lado, ~2,6 m de altura).
function ocluido(p, a, sFoco) {
  const E = pista.eixo, I = pista.info, Rr = pista.lado, Nr = pista.normal;
  const dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z, L2 = dx * dx + dy * dy + dz * dz || 1;
  for (let i = 0; i < pista.N; i += 3) {
    if (Math.abs(I[i].s - sFoco) < 24) continue;
    const c = E[i];
    let t = ((c[0] - a.x) * dx + (c[1] - a.y) * dy + (c[2] - a.z) * dz) / L2;
    if (t < 0.05) continue;
    if (t > 1) t = 1;
    const qx = a.x + dx * t - c[0], qy = a.y + dy * t - c[1], qz = a.z + dz * t - c[2];
    const lat = Math.abs(qx * Rr[i][0] + qy * Rr[i][1] + qz * Rr[i][2]);
    const alt = qx * Nr[i][0] + qy * Nr[i][1] + qz * Nr[i][2];
    if (lat < I[i].w / 2 + 0.8 && alt > -1 && alt < I[i].parede + 1.2) return true;
  }
  return false;
}
const posDe = (b) => { const t = b.body.translation(); return new THREE.Vector3(t.x, t.y, t.z); };
const velDe = (b) => { const v = b.body.linvel(); return new THREE.Vector3(v.x, v.y, v.z); };

// seguir um grupo de bolinhas por trás, com desvio automático quando outro trecho tapa a vista
function seguir(grupo, distBase, dt, k, lateral = 0) {
  const centro = new THREE.Vector3(); let sFoco = 0;
  grupo.forEach((b) => { centro.add(posDe(b)); sFoco += b.s; });
  centro.multiplyScalar(1 / grupo.length); sFoco /= grupo.length;
  let espalha = 0; grupo.forEach((b) => { espalha = Math.max(espalha, posDe(b).distanceTo(centro)); });
  const dist = Math.max(distBase, Math.min(48, espalha * 0.95 + distBase));
  // antecipa pela velocidade média (câmera "lê" a jogada)
  const vm = new THREE.Vector3(); grupo.forEach((b) => vm.add(velDe(b))); vm.multiplyScalar(1 / grupo.length);
  const q = pista.quadro(sFoco), T = V(q.T), N = V(q.N), R = V(q.R);
  alvo.copy(centro).addScaledVector(vm, 0.35).addScaledVector(T, 1.5);
  const fora = Math.sign(pista.info[q.i].k) > 0 ? -1 : 1;
  const base = lateral ? [[0.15, 0.32 + inclina, lateral, 1]] : [[-0.62, 0.62 + inclina, 0.4, 1]];
  const cands = [
    ...base, [-0.25, 0.32 + inclina * 0.5, 0.95 * fora, 1],
    [-0.62, 0.62 + inclina, 0.4, 0.55], [-0.25, 0.32, 0.95 * fora, 0.55], [-0.9, 0.28, 0.15, 0.38],
  ].map(([t, n, r, f]) => {
    const d = new THREE.Vector3().addScaledVector(T, t).addScaledVector(N, n).addScaledVector(R, r).normalize();
    d.applyAxisAngle(new THREE.Vector3(0, 1, 0), giro);
    return centro.clone().addScaledVector(d, dist * zoom * f);
  });
  if (--testeOclusao <= 0) {
    testeOclusao = 8;
    if (ocluido(cands[candAtual] || cands[0], alvo, sFoco)) {
      let escolhido = cands.length - 1;
      for (let c = 0; c < cands.length; c++) if (!ocluido(cands[c], alvo, sFoco)) { escolhido = c; break; }
      candAtual = escolhido;
    } else if (candAtual > 0 && !ocluido(cands[0], alvo, sFoco)) candAtual = 0;
  }
  aplicar(cands[Math.min(candAtual, cands.length - 1)], alvo, dt, k);
}
function aplicar(pos, olhar, dt, k) {
  if (!camIniciada || cortar) { posSuave.copy(pos); alvoSuave.copy(olhar); camIniciada = true; cortar = false; }
  const kk = transicao > 0 ? Math.max(k, 4.5) : k;
  const a = 1 - Math.exp(-dt * kk), a2 = 1 - Math.exp(-dt * kk * 1.6);
  posSuave.lerp(pos, a); alvoSuave.lerp(olhar, a2);
  camera.position.copy(posSuave); camera.lookAt(alvoSuave);
}

// ---------- Diretor: escolhe a melhor tomada, como numa transmissão de TV ----------
const legendaEl = $("legenda");
const TELA_PEQUENA = matchMedia("(max-width: 960px), (max-height: 560px)");
const diretor = { tomada: null, desde: -99, proxTeste: 0, alterna: false };
function legenda(txt) {
  if (!legendaEl) return;
  if (!txt) { legendaEl.hidden = true; return; }
  if (legendaEl.dataset.txt !== txt) {
    legendaEl.dataset.txt = txt; legendaEl.innerHTML = "<b>" + txt + "</b>"; legendaEl.hidden = false;
    legendaEl.classList.remove("in", "sumiu"); void legendaEl.offsetWidth; legendaEl.classList.add("in");
    clearTimeout(legendaEl._t);
    if (TELA_PEQUENA.matches) legendaEl._t = setTimeout(() => legendaEl.classList.add("sumiu"), 4000);
  }
}
function ativosOrdenados() { return corrida.classificacao().filter((b) => !b.chegou); }
function candidatosTomada() {
  const cl = corrida.classificacao(), ativos = cl.filter((b) => !b.chegou), lid = ativos[0], c = [];
  const ultimaChegada = corrida.estado.eventos.filter((e) => e.tipo === "chegada").slice(-1)[0];
  const est = corrida.estado;
  if (!est.largou || est.t - est.tLargada < 9) c.push({ tipo: "largada", nota: 200, txt: est.largou ? "Portão aberto: ladeira abaixo!" : "Largada: 20 escudos lado a lado" });
  if (lid && pista.chegada.s - lid.s < 55) c.push({ tipo: "chegada", nota: 100, txt: "Reta final · " + lid.time.nome + " na frente" });
  else if (ultimaChegada && corrida.estado.t - ultimaChegada.t < 3) c.push({ tipo: "chegada", nota: 95, txt: "Chegada!" });
  for (const sa of pista.saltos) {
    const voando = ativos.slice(0, 14).filter((b) => b.s > sa.sLanc - 16 && b.s < sa.sLanc + 14);
    if (voando.length) c.push({ tipo: "salto", sa, nota: 72, txt: sa.nome + " · " + voando[0].time.nome + " decola" });
  }
  for (const f of pista.funis) {
    const dentro = ativos.filter((b) => b.s >= f.sIn && b.s < f.sOut);
    if (dentro.length >= 3) c.push({ tipo: "funil", f, nota: 58 + dentro.length * 2 - cl.indexOf(dentro[0]) * 0.5, txt: f.nome + " · " + dentro.length + " bolinhas girando" });
  }
  if (ativos.length >= 2 && ativos[0].s - ativos[1].s < 1.3 && corrida.estado.largou) c.push({ tipo: "perseguir", bolas: [ativos[0], ativos[1]], nota: 55, txt: "Briga pela ponta: " + ativos[0].time.nome + " × " + ativos[1].time.nome });
  const n = cl.length;
  if (n >= 17 && !cl[n - 5].chegou && !cl[n - 4].chegou && cl[n - 5].s - cl[n - 4].s < 1.6 && corrida.estado.largou) c.push({ tipo: "perseguir", bolas: [cl[n - 5], cl[n - 4]], nota: 50, txt: "Briga contra o Z4: " + cl[n - 5].time.nome + " × " + cl[n - 4].time.nome });
  if (lid) {
    c.push({ tipo: "pelotao", nota: diretor.alterna ? 21 : 20, txt: corrida.estado.largou ? "Pelotão na " + secaoDe(lid.s) : "Na largada: 20 escudos, uma linha só" });
    c.push({ tipo: "lateral", b: lid, nota: diretor.alterna ? 20 : 21, txt: lid.time.nome + " lidera na " + secaoDe(lid.s) });
  }
  return c.sort((a, b) => b.nota - a.nota);
}
function mesmaTomada(a, b) { return a && b && a.tipo === b.tipo && a.f === b.f && a.sa === b.sa && (a.bolas ? b.bolas && a.bolas[0] === b.bolas[0] : true); }
function cameraDiretor(dt) {
  const t = performance.now() / 1000;
  if (t >= diretor.proxTeste) {
    diretor.proxTeste = t + 0.5;
    const cands = candidatosTomada(), melhor = cands[0], atual = diretor.tomada;
    const idade = t - diretor.desde;
    const aindaVale = atual && cands.find((c) => mesmaTomada(c, atual));
    let troca = false;
    if (!atual || !aindaVale) troca = idade > 1.2 || !atual;
    else if (melhor && !mesmaTomada(melhor, atual) && melhor.nota >= 95 && atual.tipo !== "chegada" && idade > 1.5) troca = true;
    else if (melhor && !mesmaTomada(melhor, atual) && melhor.nota > aindaVale.nota && idade > 6) troca = true;
    else if (idade > 13 && atual.tipo !== "largada" && atual.tipo !== "chegada") { troca = true; diretor.alterna = !diretor.alterna; }
    if (troca && melhor) {
      const escolha = idade > 13 && cands.length > 1 && mesmaTomada(melhor, atual) ? cands[1] : melhor;
      const fixa = escolha.tipo === "funil" || escolha.tipo === "salto" || escolha.tipo === "chegada";
      if (fixa) cortar = true; else transicao = 0.9;
      diretor.tomada = escolha; diretor.desde = t; candAtual = 0;
    } else if (aindaVale) diretor.tomada = { ...atual, txt: aindaVale.txt, bolas: aindaVale.bolas || atual.bolas, b: aindaVale.b || atual.b };
  }
  const tm = diretor.tomada;
  if (!tm) return;
  legenda(tm.txt);
  const up = new THREE.Vector3(0, 1, 0);
  if (tm.tipo === "largada") {
    const q0 = pista.quadro(pista.sPortao + 16), q1 = pista.quadro(pista.sPortao - 1);
    const lid = ativosOrdenados()[0];
    const olhar = corrida.estado.largou && lid ? posDe(lid).lerp(V(q1.C), 0.4) : V(q1.C);
    aplicar(V(q0.C).addScaledVector(V(q0.N), 7).addScaledVector(V(q0.R), 4), olhar, dt, 1.8);
  } else if (tm.tipo === "chegada") {
    const ch = pista.chegada, T = V(ch.T), N = V(ch.N), R = V(ch.R);
    aplicar(V(ch.pos).addScaledVector(T, 10).addScaledVector(N, 3.6).addScaledVector(R, ch.largura / 2 + 3.5), V(ch.pos).addScaledVector(T, -14).addScaledVector(N, 0.6), dt, 2);
  } else if (tm.tipo === "funil") {
    // do lado oposto ao da calha que chega (ela fica em −lado·perp a partir do centro), girando devagar
    const f = tm.f, ang = Math.atan2(f.lado * f.perp[2], f.lado * f.perp[0]) - 0.35 + (performance.now() / 1000 - diretor.desde) * 0.1;
    const raio = f.Rr * 1.35;
    const pos = new THREE.Vector3(f.centro[0] + Math.cos(ang) * raio, f.yRim + f.Rr * 0.95 + 3, f.centro[2] + Math.sin(ang) * raio);
    aplicar(pos, new THREE.Vector3(f.centro[0], f.yFuro + 1.4, f.centro[2]), dt, 2.5);
  } else if (tm.tipo === "salto") {
    const sa = tm.sa, B = V(sa.borda), dir = V(sa.dir), perp = V(sa.perp);
    aplicar(B.clone().addScaledVector(perp, 19).addScaledVector(dir, -2).addScaledVector(up, 9), B.clone().addScaledVector(dir, 5).addScaledVector(up, -3), dt, 2);
  } else if (tm.tipo === "perseguir") {
    seguir(tm.bolas.filter((b) => !b.chegou).length ? tm.bolas.filter((b) => !b.chegou) : tm.bolas, 7, dt, 3.2);
  } else if (tm.tipo === "lateral") {
    const b = ativosOrdenados()[0] || tm.b;
    seguir([b], 9, dt, 2.6, 1.1);
  } else {
    const ativos = ativosOrdenados(); const lista = ativos.length ? ativos : corrida.bolas.slice();
    let grupo = lista.filter((b) => b.s >= lista[0].s - 45);
    if (grupo.length < 4) grupo = lista.slice(0, Math.min(4, lista.length));
    seguir(grupo, 12, dt, 2.4);
  }
}

function atualizarCamera(dt) {
  if (transicao > 0) transicao -= dt;
  if (modoCam !== "diretor") legenda(null);
  if (modoCam === "diretor") return cameraDiretor(dt);
  if (modoCam === "livre") {
    const vel = (teclas.has("shift") ? 60 : 18) * dt;
    const frente = new THREE.Vector3(-Math.cos(livre.az), 0, -Math.sin(livre.az)), direita = new THREE.Vector3(-Math.sin(livre.az), 0, Math.cos(livre.az)).negate();
    if (teclas.has("w")) livre.alvo.addScaledVector(frente, vel);
    if (teclas.has("s")) livre.alvo.addScaledVector(frente, -vel);
    if (teclas.has("d")) livre.alvo.addScaledVector(direita, -vel);
    if (teclas.has("a")) livre.alvo.addScaledVector(direita, vel);
    if (teclas.has("e")) livre.alvo.y += vel;
    if (teclas.has("q")) livre.alvo.y -= vel;
    const pos = livre.alvo.clone().add(new THREE.Vector3(Math.cos(livre.el) * Math.cos(livre.az), Math.sin(livre.el), Math.cos(livre.el) * Math.sin(livre.az)).multiplyScalar(livre.dist));
    aplicar(pos, livre.alvo, dt, 12);
    return;
  }
  if (modoCam === "panorama") {
    anguloPanorama += dt * 0.04;
    const esfera = tamPista.length() / 2, dist = (esfera / Math.sin((camera.fov * Math.PI) / 360)) * 0.95 * zoom;
    const el = 0.42 + inclina * 0.6, az = anguloPanorama + giro;
    aplicar(centroPista.clone().add(new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).multiplyScalar(dist)), centroPista, dt, 1.2);
    return;
  }
  if (modoCam === "lider" || modoCam === "time") {
    const cl = corrida.classificacao();
    const b = modoCam === "time" ? corrida.bolas.find((x) => x.time.id === meuTime) || cl[0] : cl.find((x) => !x.chegou) || cl[0];
    seguir([b], 8, dt, 3.2);
    return;
  }
  const ativos = ativosOrdenados(); const lista = ativos.length ? ativos : corrida.bolas.slice();
  let grupo = lista.filter((b) => b.s >= lista[0].s - 45);
  if (grupo.length < 4) grupo = lista.slice(0, Math.min(4, lista.length));
  seguir(grupo, 12, dt, 2.4);
}

// ---------- laço principal ----------
let ultimo = performance.now(), ultimaTabela = 0;
const qTmp = new THREE.Quaternion();
function quadroAnimacao(agora) {
  const dt = Math.min(0.05, (agora - ultimo) / 1000); ultimo = agora;
  if (corrida && rodando && velocidade > 0) {
    acumulado += dt * velocidade;
    let n = 0;
    while (acumulado >= PASSO && n < 60) { corrida.passo(); acumulado -= PASSO; n++; }
    if (n >= 60) acumulado = 0;
  }
  if (corrida) {
    for (const b of corrida.bolas) {
      const m = malhasBolas[b.time.id]; if (!m) continue;
      const t = b.body.translation(), r = b.body.rotation();
      m.position.set(t.x, t.y, t.z); m.quaternion.set(r.x, r.y, r.z, r.w);
      const sp = etiquetas[b.time.id];
      const longe = camera.position.distanceTo(m.position);
      const escala = Math.max(b.time.id === meuTime ? 1.5 : 1, Math.min(6, longe / 22));
      sp.position.set(t.x, t.y + 1.05 * Math.max(1, escala * 0.8), t.z);
      sp.scale.set(1.15 * escala, 0.43 * escala, 1);
      sp.material.opacity = b.time.id === meuTime ? 1 : 0.9;
    }
    corrida.helices.forEach(({ body }, k) => { const t = body.translation(), r = body.rotation(); malhasHelices[k].position.set(t.x, t.y, t.z); malhasHelices[k].quaternion.set(r.x, r.y, r.z, r.w); });
    corrida.pistoes.forEach(({ body }, k) => { const t = body.translation(), r = body.rotation(); malhasPistoes[k].position.set(t.x, t.y, t.z); malhasPistoes[k].quaternion.set(r.x, r.y, r.z, r.w); });
    const sinc = (lista, malhas) => lista.forEach(({ body }, k) => { const t = body.translation(), r = body.rotation(); malhas[k].position.set(t.x, t.y, t.z); malhas[k].quaternion.set(r.x, r.y, r.z, r.w); });
    sinc(corrida.martelos, malhasMartelos); sinc(corrida.estacas, malhasEstacas); sinc(corrida.moinhos, malhasMoinhos); sinc(corrida.cortinas, malhasCortinas);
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
    if (TOQUE) { const d = $("dica-toque"); d.hidden = false; setTimeout(() => { d.hidden = true; }, 6500); }
    novaCorrida();
    requestAnimationFrame(quadroAnimacao);
  } catch (e) {
    console.error(e);
    $("carregando").innerHTML = "<p>Não deu para montar a corrida: " + String(e.message || e) + "</p>";
  }
})();

// modo de teste no console
window.VCCorrida = { get corrida() { return corrida; }, pista, camera: trocarCamera, velocidade: (v) => { velocidade = v; } };
