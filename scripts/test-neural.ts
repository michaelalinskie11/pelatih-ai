// Uji otak RL versi browser: hitungannya harus sama dengan PyTorch, dan rapornya mirip saat bertanding.
//   npx tsx scripts/test-neural.ts [jumlah laga]
import { existsSync, readFileSync } from "node:fs";
import { createMatch, step } from "../src/sim/match";
import { decodeBrain, forward, observe, type BrainFile } from "../src/sim/neural";

const DIR = "public/models/otak/";
const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};

// 1) Keadaan yang sama → penglihatan & jawaban yang sama.
const fx = read("scripts/fixtures/neural-parity.json");
const brain = decodeBrain(read(DIR + fx.brain) as BrainFile);
let obsGap = 0;
let outGap = 0;
for (const c of fx.cases) {
  const s = createMatch(1);
  s.players.forEach((p, i) => {
    p.pos = { x: c.pos[i * 2], y: c.pos[i * 2 + 1] };
    p.vel = { x: c.vel[i * 2], y: c.vel[i * 2 + 1] };
    p.stamina = c.stamina[i];
    p.thinkTimer = c.think[i];
    const a = c.attr.slice(i * 5, i * 5 + 5).map((x: number) => x * 30 + 70);
    p.attrs = { pace: a[0], shooting: a[1], passing: a[2], stamina: a[3], keeping: a[4] };
  });
  s.ball.pos = { x: c.ball[0], y: c.ball[1] };
  s.ball.vel = { x: c.ballVel[0], y: c.ballVel[1] };
  s.ball.owner = c.owner < 0 ? null : s.players[c.owner].id;
  fx.players.forEach((pi: number, k: number) => {
    const o = observe(s, pi);
    o.forEach((x, j) => (obsGap = Math.max(obsGap, Math.abs(x - c.obs[k][j]))));
    forward(brain, o).forEach((x, j) => (outGap = Math.max(outGap, Math.abs(x - c.logits[k][j]))));
  });
}
check(obsGap < 1e-4, `Penglihatan pemain sama dengan PyTorch (beda terbesar ${obsGap.toExponential(1)})`);
check(outGap < 1e-2, `Jawaban jaringan sama dengan PyTorch (beda terbesar ${outGap.toExponential(1)})`);

// 2) Bertanding sungguhan di mesin TypeScript, sebagai tuan rumah dan tamu.
const matches = Number(process.argv[2] ?? 40);
const gens = existsSync(DIR + "index.json") ? read(DIR + "index.json").generations : [];
for (const g of gens) {
  const b = decodeBrain(read(DIR + g.file) as BrainFile);
  let win = 0;
  let gf = 0;
  let ga = 0;
  for (let i = 0; i < matches; i++) {
    const side = i % 2 ? "away" : "home";
    const other = i % 2 ? "home" : "away";
    const r = (k: number) => ((i * 37 + k * 53) % 100) / 100;
    const s = createMatch(1000 + i, { duration: 120, tactics: { [other]: { defensiveLine: r(1), pressing: r(2), width: r(3), directness: r(4) } }, neural: { [side]: b } });
    while (s.phase !== "fulltime") step(s);
    gf += s.stats[side].goals;
    ga += s.stats[other].goals;
    if (s.stats[side].goals > s.stats[other].goals) win++;
  }
  const line = `menang ${Math.round((win / matches) * 100)}%, gol ${(gf / matches).toFixed(2)}-${(ga / matches).toFixed(2)}`;
  console.log(`   ${g.file} (${g.minutes} menit latihan): browser ${line} | PyTorch menang ${Math.round(g.win * 100)}%, gol ${g.gf}-${g.ga}`);
  if (g === gens.at(-1)) check(Math.abs(win / matches - g.win) < 0.2, "Rapor otak terbaik di browser mendekati rapor latihan");
}
console.log(failed ? `\n${failed} tes gagal` : "\nSemua tes lulus");
process.exit(failed ? 1 : 0);
