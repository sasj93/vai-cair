// Resubol sem gráficos: joga muitas partidas e mede se o jogo está calibrado.
//   node tools/testar-resubol.mjs [partidas=2000]
// Mede: gols por partida, placares mais comuns, % de 0 a 0 aos 30 s, % que vai ao gol de ouro e quanto ele
// dura, quem vence (o campo é simétrico: deve dar ~50%), batidas na parede por segundo e bolas na trave.
import { criarPartida, CAMPO } from "../js/resubol/fisica.js";

const N = Number(process.argv[2] || 2000);
const t0 = Date.now();
const placares = {}, gols = [], duracaoOuro = [];
let ouro = 0, zeroAos30 = 0, venceNos = 0, batidas = 0, traves = 0, tempoTotal = 0, saidas = 0;
for (let k = 0; k < N; k++) {
  const p = criarPartida({ semente: 1000 + k * 7919 });
  let golsAte30 = 0;
  while (p.estado.fase !== "fim" && p.estado.t < 120) p.avancar(1 / 60);
  for (const e of p.estado.eventos) {
    if (e.tipo === "gol" && e.t <= CAMPO.tempo) golsAte30++;
    if (e.tipo === "batida") batidas++;
    if (e.tipo === "trave") traves++;
    if (e.tipo === "saida") saidas++;
  }
  if (!golsAte30) zeroAos30++;
  if (p.estado.ouro) { ouro++; duracaoOuro.push(p.estado.t - CAMPO.tempo); }
  if (p.estado.vencedor === "nos") venceNos++;
  const pl = `${Math.max(p.estado.nos, p.estado.eles)}–${Math.min(p.estado.nos, p.estado.eles)}`;
  placares[pl] = (placares[pl] || 0) + 1;
  gols.push(p.estado.nos + p.estado.eles);
  tempoTotal += p.estado.t;
}
const pct = (x) => ((100 * x) / N).toFixed(1) + "%";
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] || 0;
console.log(`${N} partidas em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(`gols por partida: média ${(gols.reduce((a, b) => a + b, 0) / N).toFixed(2)} · mediana ${med(gols)} · máx ${Math.max(...gols)}`);
console.log(`placares (vencedor–perdedor): ${Object.entries(placares).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k} ${pct(v)}`).join(" · ")}`);
console.log(`0 a 0 aos 30 s: ${pct(zeroAos30)} · foi ao gol de ouro: ${pct(ouro)} (duração mediana ${med(duracaoOuro).toFixed(1)} s, máx ${Math.max(0, ...duracaoOuro).toFixed(1)} s)`);
console.log(`time do jogador venceu: ${pct(venceNos)} (campo simétrico: o esperado é ~50%)`);
console.log(`batidas na parede: ${(batidas / tempoTotal).toFixed(2)} por segundo · bolas na trave: ${(traves / N).toFixed(2)} por partida · saídas de bola: ${(saidas / N).toFixed(1)} por partida`);
