// Statistik rata-rata simulasi TypeScript, pembanding untuk versi PyTorch (rl/check_port.py).
import { writeFileSync } from "node:fs";
import { simulateFull } from "../src/sim/match";

const MATCHES = 240;
const sum: Record<string, number> = { goals: 0, shots: 0, passes: 0, steals: 0, saves: 0, poss: 0, stamina: 0 };
for (let seed = 1; seed <= MATCHES; seed++) {
  const s = simulateFull(seed, { duration: 120 });
  for (const t of [s.stats.home, s.stats.away]) {
    for (const k of ["goals", "shots", "passes", "steals", "saves"] as const) sum[k] += t[k];
    sum.poss += t.possession;
  }
  const field = s.players.filter((p) => p.role !== "GK");
  sum.stamina += (2 * field.reduce((a, p) => a + p.stamina, 0)) / field.length;
}
for (const k of Object.keys(sum)) sum[k] /= MATCHES * 2;
writeFileSync("rl/baseline.json", JSON.stringify({ matches: MATCHES, ...sum }, null, 2) + "\n");
console.log(sum);
