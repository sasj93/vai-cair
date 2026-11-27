// Mede se a corrida é emocionante ou monótona, rodando muitas corridas completas sem gráficos, em paralelo.
//
//   node tools/medir-emocao.mjs [corridas=24] [processos=8] [semente inicial=1000]
//
// Por corrida, acompanha a liderança (líder = quem está mais longe na pista, até alguém cruzar a linha):
//   - quem ficou MAIS TEMPO na frente, e em que lugar terminou;
//   - quem liderava ao passar 25%, 50% e 75% do percurso, e se venceu;
//   - trocas de liderança (o novo líder precisa ficar 2 s na frente para contar);
//   - distância entre 1º e 2º (mediana, e % do tempo com mais de 25 m: corrida "decidida");
//   - % do tempo em que o vencedor final estava na frente.
// No fim, as médias. Uma corrida emocionante tem muitas trocas, vencedor pouco previsível pelo líder
// do meio da prova e pouco tempo com o líder disparado.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const RAIZ = new URL("../", import.meta.url);

if (isMainThread) {
  const corridas = Number(process.argv[2] || 24), processos = Math.min(corridas, Number(process.argv[3] || 8)), s0 = Number(process.argv[4] || 1000);
  const sementes = Array.from({ length: corridas }, (_, k) => s0 + k * 7919);
  const fatias = Array.from({ length: processos }, (_, p) => sementes.filter((_, k) => k % processos === p));
  const t0 = Date.now(), res = [];
  await Promise.all(fatias.map((lista) => new Promise((ok, erro) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: lista });
    w.on("message", (r) => { res.push(r); console.log(linha(r)); });
    w.on("error", erro); w.on("exit", ok);
  })));
  resumo(res, (Date.now() - t0) / 1000);
} else {
  const { construirPista } = await import(new URL("js/corrida/pista.js", RAIZ));
  const { criarCorrida } = await import(new URL("js/corrida/fisica.js", RAIZ));
  const RAPIER = (await import(new URL("vendor/rapier/rapier.mjs", RAIZ))).default;
  await RAPIER.init();
  const win = {};
  new Function("window", readFileSync(new URL("js/snapshot.js", RAIZ), "utf8"))(win);
  const times = win.VC_SNAPSHOT.teams.map((t) => ({ id: t.id, nome: t.short, sigla: t.abbr }));
  const pista = construirPista();
  for (const semente of workerData) parentPort.postMessage(correr(RAPIER, pista, times, semente, criarCorrida));
}

function correr(RAPIER, pista, times, semente, criarCorrida) {
  const c = criarCorrida(RAPIER, pista, times, { semente });
  const fim = pista.chegada.s, marcos = [0.25, 0.5, 0.75], noMarco = {};
  const tempoNaFrente = {}, gaps = [], travadas = {}, emp = {}, res = {};
  const secao = (sx) => (pista.secoes.find((x) => sx >= x.s0 && sx < x.s1) || { nome: "?" }).nome;
  let lider = null, candidato = null, candDesde = 0, trocas = 0, ultimaAmostra = 0;
  const AMOSTRA = 0.25;
  while (!c.estado.encerrada && c.estado.t < 900) {
    if (!c.estado.largou && c.estado.t >= 1.5) c.abrirPortao();
    c.passo();
    for (const b of c.bolas) {
      // onde as bolinhas travam (empurrão automático) e saem da pista (resgate)
      if (b.empurroes !== (emp[b.time.id] || 0)) { emp[b.time.id] = b.empurroes; const k = secao(b.s); travadas[k] = (travadas[k] || 0) + 1; }
      if (b.resgates !== (res[b.time.id] || 0)) { res[b.time.id] = b.resgates; const k = "resgate " + secao(b.maxS); travadas[k] = (travadas[k] || 0) + 1; }
    }
    if (!c.estado.largou || c.estado.t - ultimaAmostra < AMOSTRA) continue;
    ultimaAmostra = c.estado.t;
    if (c.estado.chegaram > 0) continue; // a disputa pela vitória acabou
    const ativos = c.bolas.filter((b) => !b.chegou).sort((a, b) => b.s - a.s);
    const p = ativos[0], seg = ativos[1];
    if (c.estado.t - c.estado.tLargada > 5) {
      // liderança "estável": quem assume precisa ficar 2 s na frente
      if (p.time.id !== (candidato && candidato.time.id)) { candidato = p; candDesde = c.estado.t; }
      if (candidato && (!lider || candidato.time.id !== lider.time.id) && c.estado.t - candDesde >= 2) { if (lider) trocas++; lider = candidato; }
      if (lider) tempoNaFrente[lider.time.id] = (tempoNaFrente[lider.time.id] || 0) + AMOSTRA;
      if (seg) gaps.push(p.s - seg.s);
    }
    for (const m of marcos) if (noMarco[m] == null && p.s >= fim * m) noMarco[m] = p.time.id;
  }
  const cl = c.classificacao(), lugar = (id) => cl.findIndex((b) => b.time.id === id) + 1;
  const sig = (id) => times.find((t) => t.id === id).sigla;
  const ordenado = Object.entries(tempoNaFrente).sort((a, b) => b[1] - a[1]);
  const total = ordenado.reduce((a, [, t]) => a + t, 0) || 1;
  const [maisTempo, tMais] = ordenado[0] || [null, 0];
  const vencedor = cl[0].time.id;
  const g = gaps.slice().sort((a, b) => a - b);
  return {
    semente, vencedor: sig(vencedor), trocas, duracao: c.estado.t,
    maisTempo: maisTempo && sig(maisTempo), pctMais: tMais / total, lugarMais: maisTempo ? lugar(maisTempo) : null,
    pctVencedorNaFrente: (tempoNaFrente[vencedor] || 0) / total,
    marcos: Object.fromEntries(marcos.map((m) => [m, noMarco[m] ? { s: sig(noMarco[m]), lugar: lugar(noMarco[m]) } : null])),
    gapMediana: g[Math.floor(g.length / 2)] || 0, pctDisparado: gaps.filter((x) => x > 25).length / Math.max(1, gaps.length),
    lideres: ordenado.length, travadas, naoChegaram: c.bolas.filter((b) => !b.chegou).length, ultimo: Math.max(...c.bolas.map((b) => b.tempo || 0)),
  };
}

function linha(r) {
  const m = (k) => (r.marcos[k] ? `${r.marcos[k].s}→${r.marcos[k].lugar}º` : "-");
  return `semente ${String(r.semente).padStart(6)} · venceu ${r.vencedor} · mais tempo na frente: ${r.maisTempo} (${(r.pctMais * 100).toFixed(0)}%, terminou ${r.lugarMais}º) · líder em 25/50/75%: ${m(0.25)} ${m(0.5)} ${m(0.75)} · trocas ${r.trocas} · ${r.lideres} líderes · 1º–2º mediana ${r.gapMediana.toFixed(1)} m, disparado ${(r.pctDisparado * 100).toFixed(0)}% do tempo`;
}

function resumo(res, seg) {
  const n = res.length, pct = (x) => ((100 * x) / n).toFixed(0) + "%";
  const media = (f) => res.reduce((a, r) => a + f(r), 0) / n;
  const venceMarco = (k) => res.filter((r) => r.marcos[k] && r.marcos[k].lugar === 1).length;
  console.log(`\n=== ${n} corridas em ${seg.toFixed(0)} s ===`);
  console.log(`quem ficou mais tempo na frente venceu:   ${pct(res.filter((r) => r.lugarMais === 1).length)}  (terminou no pódio: ${pct(res.filter((r) => r.lugarMais <= 3).length)})`);
  console.log(`líder aos 25% venceu: ${pct(venceMarco(0.25))} · aos 50%: ${pct(venceMarco(0.5))} · aos 75%: ${pct(venceMarco(0.75))}`);
  console.log(`tempo médio do mais-tempo-na-frente liderando: ${(media((r) => r.pctMais) * 100).toFixed(0)}% da corrida · do vencedor: ${(media((r) => r.pctVencedorNaFrente) * 100).toFixed(0)}%`);
  console.log(`trocas de liderança por corrida: ${media((r) => r.trocas).toFixed(1)} · bolinhas diferentes na liderança: ${media((r) => r.lideres).toFixed(1)}`);
  console.log(`distância 1º–2º (mediana): ${media((r) => r.gapMediana).toFixed(1)} m · tempo com o líder disparado (>25 m): ${(media((r) => r.pctDisparado) * 100).toFixed(0)}%`);
  console.log(`duração média: ${media((r) => r.duracao).toFixed(0)} s · bolinhas que não chegaram (limite de 150 s após o 1º): ${res.reduce((a, r) => a + r.naoChegaram, 0)}`);
  const tv = {};
  for (const r of res) for (const [k, v] of Object.entries(r.travadas)) tv[k] = (tv[k] || 0) + v;
  console.log("travadas por corrida, por trecho: " + Object.entries(tv).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${(v / n).toFixed(1)}`).join(" · "));
}
