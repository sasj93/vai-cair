// Teste do motor com os dados reais do snapshot: node tools/testar-motor.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { VCEngineFactory } = require("../js/engine.js");

const src = readFileSync(new URL("../js/snapshot.js", import.meta.url), "utf8");
const window = {};
new Function("window", src)(window);
const snap = window.VC_SNAPSHOT;
const E = VCEngineFactory();
const name = Object.fromEntries(snap.teams.map((t) => [t.id, t.short]));
const input = {
  teamIds: snap.teams.map((t) => t.id),
  matches: snap.matches.map(([id, date, h, a, hs, as, state]) => ({ id, date, h, a, hs, as, state })),
};
const pct = (x) => (x * 100).toFixed(1).padStart(5) + "%";

let t0 = Date.now();
const S = E.prepare(input);
console.log(`prepare ${Date.now() - t0}ms · jogos ajustados ${S.model.matches} · muH ${S.model.muH.toFixed(3)} muA ${S.model.muA.toFixed(3)} rho ${S.model.rho}`);

// calibração dentro da amostra: log-loss do modelo x frequências base
{
  let ll = 0, llb = 0, n = 0, br = 0;
  const base = [0, 0, 0];
  input.matches.filter((m) => m.state === "post").forEach((m) => base[E.outcomeOf(m.hs, m.as)]++);
  const tot = base[0] + base[1] + base[2];
  const fr = base.map((b) => b / tot);
  const M = S.model, idx = S.idx;
  for (const m of input.matches.filter((m) => m.state === "post")) {
    const hi = idx[m.h], ai = idx[m.a];
    const lh = M.muH * M.att[hi] * M.def[ai], la = M.muA * M.att[ai] * M.def[hi];
    // probabilidade V/E/D (Poisson simples para a checagem)
    let p = [0, 0, 0];
    const f = (l, k) => Math.exp(-l) * l ** k / [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800][k];
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) p[E.outcomeOf(i, j)] += f(lh, i) * f(la, j);
    const o = E.outcomeOf(m.hs, m.as);
    ll -= Math.log(p[o]); llb -= Math.log(fr[o]); n++;
    br += p.reduce((s, v, k) => s + (v - (k === o ? 1 : 0)) ** 2, 0);
  }
  console.log(`log-loss modelo ${(ll / n).toFixed(4)} · base ${(llb / n).toFixed(4)} · Brier ${(br / n).toFixed(4)} · freq V/E/D ${fr.map(pct).join(" ")}`);
}

console.log("\nJogos restantes (prob. V/E/D do mandante):");
for (const r of S.rem) console.log(`  ${name[S.ids[r.hi]].padEnd(14)} x ${name[S.ids[r.ai]].padEnd(14)} xG ${r.xgH.toFixed(2)}-${r.xgA.toFixed(2)}  ${r.p.map(pct).join(" ")}`);

t0 = Date.now();
const sim = E.createSim(S, 1);
sim.run(100000);
const sum = E.summarize(S, sim.state);
console.log(`\nMonte Carlo 100k: ${Date.now() - t0}ms`);
t0 = Date.now();
const math = E.mathStatus(S);
console.log(`status matemático: ${Date.now() - t0}ms`);
const order = S.ids.map((id, i) => i).sort((a, b) => sum.expPts[b] - sum.expPts[a]);
for (const i of order) console.log(`  ${name[S.ids[i]].padEnd(14)} pts ${S.base.pts[i]} → ${sum.expPts[i].toFixed(1)}  queda ${pct(sum.rel[i])}  ${math[i].status}`);
console.log("\nZ4 mais prováveis:");
for (const z of sum.z4.slice(0, 6)) console.log("  " + pct(z.p) + "  " + z.teams.map((i) => name[S.ids[i]]).join(", "));

for (const nm of ["Corinthians", "Grêmio", "Mirassol", "Internacional", "Botafogo", "Vitória", "São Paulo"]) {
  const t = S.ids.indexOf(snap.teams.find((x) => x.short === nm).id);
  t0 = Date.now();
  const a = E.analyzeTeam(S, t);
  const ms = Date.now() - t0;
  console.log(`\n== ${nm}: ${a.status} (${ms}ms) rivais: ${(a.rivals || []).map((i) => name[S.ids[i]]).join(", ")} · cenários ${a.totalScenarios || "-"}`);
  if (!a.combos) continue;
  const w = a.weights, tw = w.safe + w.saldo + w.rel;
  console.log(`   exato ponderado: salvo ${pct(w.safe / tw)} · saldo ${pct(w.saldo / tw)} · cai ${pct(w.rel / tw)}`);
  for (const c of a.combos) {
    const lbl = c.own.map((o) => "VED"[o]).join("");
    console.log(`   ${lbl} (${c.pts}pts) ${c.verdict.padEnd(6)} salvo ${pct(c.pSafe)} saldo ${pct(c.pSaldo)} cai ${pct(c.pRel)} · vars ${(c.vars || []).length} · cubos ${c.safeCubes ? c.safeCubes.cubes.length : "-"}`);
    if (c.safeCubes && c.safeCubes.cubes.length) {
      for (const cb of c.safeCubes.cubes.slice(0, 4)) {
        const lits = cb.masks.map((m, j) => (m === 7 ? null : `${c.vars[j]}:${["", "M", "E", "M/E", "V", "M/V", "E/V"][m]}`)).filter(Boolean);
        console.log(`       ${pct(cb.p / (c.weight || 1))} ${lits.join(" & ")}`);
      }
    }
  }
}
