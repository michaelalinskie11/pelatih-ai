// Matriks taktik: setiap taktik Garuda (home) vs setiap gaya lawan Rajawali (away).
// Tujuannya memastikan pilihan taktik BERMAKNA: tiap gaya lawan sebaiknya punya penangkal berbeda.
// Pakai: npx tsx scripts/tactics-matrix.ts [pertandingan_per_sel]

import { BALANCED, OPPONENT_STYLES } from "../src/coach/tactics";
import { simulateFull } from "../src/sim/match";
import type { Tactics } from "../src/sim/types";

const N = Number(process.argv[2] ?? 20);

const HOME_OPTIONS: { name: string; tactics: Tactics }[] = [
  { name: "Seimbang", tactics: BALANCED },
  ...OPPONENT_STYLES.map((s) => ({ name: s.name, tactics: s.tactics })),
  { name: "Serang sayap", tactics: { defensiveLine: 0.6, pressing: 0.5, width: 0.92, directness: 0.5 } },
  { name: "Rapat tengah", tactics: { defensiveLine: 0.5, pressing: 0.5, width: 0.1, directness: 0.5 } },
];

const started = performance.now();
const header = ["Garuda \\ Rajawali".padEnd(18), ...OPPONENT_STYLES.map((s) => s.name.padStart(16))].join("");
console.log(`Nilai = poin rata-rata Garuda per laga (menang 3, seri 1) | selisih gol rata-rata\n`);
console.log(header);

for (const home of HOME_OPTIONS) {
  const cells: string[] = [];
  for (const away of OPPONENT_STYLES) {
    let points = 0;
    let diff = 0;
    for (let seed = 1; seed <= N; seed++) {
      const s = simulateFull(seed * 7919, { home: home.tactics, away: away.tactics });
      const d = s.stats.home.goals - s.stats.away.goals;
      diff += d;
      points += d > 0 ? 3 : d === 0 ? 1 : 0;
    }
    cells.push(`${(points / N).toFixed(2)} | ${(diff / N >= 0 ? "+" : "") + (diff / N).toFixed(1)}`.padStart(16));
  }
  console.log(home.name.padEnd(18) + cells.join(""));
}
console.log(`\n(${((performance.now() - started) / 1000).toFixed(0)} detik)`);
