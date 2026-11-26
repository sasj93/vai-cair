// Perfil da corrida por trecho: tempo médio, empurrões e resgates. node tools/perfil-corrida.mjs [semente]
import { construirPista } from "../js/corrida/pista.js";
import { criarCorrida } from "../js/corrida/fisica.js";
const RAPIER = (await import("../vendor/rapier/rapier.mjs")).default;
await RAPIER.init();
const pista = construirPista();
const times = Array.from({ length: 20 }, (_, k) => ({ id: String(k), nome: "T" + k, sigla: "T" + k }));
const c = criarCorrida(RAPIER, pista, times, { semente: Number(process.argv[2] || 12345) });
const idxSec = (s) => pista.secoes.findIndex((x) => s >= x.s0 && s < x.s1);
const entrada = {}, dur = pista.secoes.map(() => []), emp = pista.secoes.map(() => 0), prevE = {};
while (!c.estado.encerrada && c.estado.t < 900) {
  if (!c.estado.largou && c.estado.t > 1.5) c.abrirPortao();
  c.passo();
  for (const b of c.bolas) {
    const k = idxSec(b.maxS);
    const e = entrada[b.time.id];
    if (!e || e.k !== k) {
      if (e && e.k >= 0 && k > e.k) dur[e.k].push(c.estado.t - e.t);
      entrada[b.time.id] = { k, t: c.estado.t };
    }
    if (prevE[b.time.id] != null && b.empurroes > prevE[b.time.id] && k >= 0) emp[k]++;
    prevE[b.time.id] = b.empurroes;
  }
}
const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] : NaN);
console.log("trecho".padEnd(20), "m".padStart(5), "mediana s".padStart(10), "m/s".padStart(6), "empurrões".padStart(10));
pista.secoes.forEach((s, k) => {
  const L = s.s1 - s.s0, m = med(dur[k]);
  console.log(s.nome.padEnd(20), L.toFixed(0).padStart(5), (isNaN(m) ? "-" : m.toFixed(1)).padStart(10), (isNaN(m) ? "-" : (L / m).toFixed(1)).padStart(6), String(emp[k]).padStart(10));
});
console.log("tempo total", c.estado.t.toFixed(0), "s; chegaram", c.estado.chegaram);
