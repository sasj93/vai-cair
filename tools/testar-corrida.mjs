// Roda a corrida inteira no terminal, sem gráficos: node tools/testar-corrida.mjs [semente]
import { readFileSync } from "node:fs";
import { construirPista } from "../js/corrida/pista.js";
import { criarCorrida } from "../js/corrida/fisica.js";

const RAPIER = (await import("../vendor/rapier/rapier.mjs")).default;
await RAPIER.init();
const win = {};
new Function("window", readFileSync(new URL("../js/snapshot.js", import.meta.url), "utf8"))(win);
const times = win.VC_SNAPSHOT.teams.map((t) => ({ id: t.id, nome: t.short, sigla: t.abbr }));

const t0 = Date.now();
const pista = construirPista();
console.log(`pista: ${pista.comprimento.toFixed(0)} m, ${pista.N} amostras, colisão ${pista.colisao.idx.length / 3} triângulos, ${pista.pinos.length} pinos, ${pista.rebatedores.length} rebatedores · ${Date.now() - t0} ms`);
console.log(pista.secoes.map((s) => `${s.nome} ${s.s0.toFixed(0)}–${s.s1.toFixed(0)}`).join(" | "));
// sobreposição: trechos distantes na pista que se cruzam no espaço (devem ter ≥ 4 m de folga vertical)
{
  const E = pista.eixo, I = pista.info; let conflitos = 0;
  for (let i = 0; i < pista.N; i += 5) for (let j = i + 5; j < pista.N; j += 5) {
    if (I[j].s - I[i].s < 40) continue;
    const dh = Math.hypot(E[i][0] - E[j][0], E[i][2] - E[j][2]), dv = Math.abs(E[i][1] - E[j][1]);
    if (dh < (I[i].w + I[j].w) / 2 + 1 && dv < 4.2) { if (conflitos < 5) console.log(`  CRUZAMENTO s=${I[i].s.toFixed(0)} x s=${I[j].s.toFixed(0)} (dh ${dh.toFixed(1)} dv ${dv.toFixed(1)})`); conflitos++; }
  }
  for (const f of pista.funis) for (let i = 0; i < pista.N; i += 5) {
    if (Math.abs(I[i].s - f.sIn) < 30 || Math.abs(I[i].s - f.sOut) < 30) continue;
    const dh = Math.hypot(E[i][0] - f.centro[0], E[i][2] - f.centro[2]);
    if (dh < f.Rr + I[i].w / 2 + 1 && E[i][1] > f.yOut - 3 && E[i][1] < f.yRim + 4) { if (conflitos < 8) console.log(`  FUNIL ${f.nome} cruza s=${I[i].s.toFixed(0)}`); conflitos++; }
  }
  console.log(`cruzamentos: ${conflitos} · funis: ${pista.funis.map((f) => f.nome + " (borda " + f.Rr + " m, fundo " + f.D + " m)").join(", ")}`);
  console.log(`obstáculos: ${pista.defletores.length} defletores, ${pista.martelos.length} martelos, ${pista.estacas.length} bate-estacas, ${pista.helices.length} hélices, ${pista.pistoes.length} pistões`);
}
console.log(`queda total: ${(pista.eixo[0][1] - pista.eixo[pista.N - 1][1]).toFixed(1)} m · chegada em s=${pista.chegada.s.toFixed(0)}`);

const semente = Number(process.argv[2] || 12345);
const c = criarCorrida(RAPIER, pista, times, { semente });
const secao = (s) => (pista.secoes.find((x) => s >= x.s0 && s < x.s1) || { nome: "?" }).nome;
const t1 = Date.now();
let proxLog = 0;
while (!c.estado.encerrada && c.estado.t < 700) {
  if (!c.estado.largou && c.estado.t >= 1.5) c.abrirPortao();
  c.passo();
  // tempo de cada bolinha em cada funil
  for (const b of c.bolas) { const pr = b.funilAtual; }
  if (c.estado.t >= proxLog) {
    const cl = c.classificacao(), lider = cl[0], ultimo = cl[cl.length - 1];
    const vel = Math.hypot(...Object.values(lider.body.linvel()));
    console.log(`t=${c.estado.t.toFixed(0).padStart(3)}s  líder ${lider.time.sigla} s=${lider.s.toFixed(0)} (${secao(lider.s)}) ${vel.toFixed(1)} m/s · último ${ultimo.time.sigla} s=${ultimo.s.toFixed(0)} (${secao(ultimo.s)}) · chegaram ${c.estado.chegaram}`);
    proxLog += 15;
  }
}
const sim = c.estado.t, real = (Date.now() - t1) / 1000;
console.log(`\nsimulados ${sim.toFixed(0)} s em ${real.toFixed(1)} s reais (${(sim / real).toFixed(1)}x tempo real)`);
const ev = c.estado.eventos;
const resg = {}; ev.filter((e) => e.tipo === "resgate").forEach((e) => (resg[e.id] = (resg[e.id] || 0) + 1));
console.log(`resgates: ${ev.filter((e) => e.tipo === "resgate").length} · empurrões: ${c.bolas.reduce((a, b) => a + b.empurroes, 0)}`);
c.classificacao().forEach((b, k) => console.log(`${String(k + 1).padStart(2)}. ${b.time.nome.padEnd(14)} ${b.chegou ? b.tempo.toFixed(1) + " s" : "não chegou (s=" + b.s.toFixed(0) + ", " + secao(b.s) + ")"}  empurrões ${b.empurroes} resgates ${b.resgates}`));
