// Jalankan banyak pertandingan tanpa tampilan untuk mengecek apakah simulasi masuk akal.
// Pakai: npx tsx scripts/sim-stats.ts [jumlah_pertandingan]
//
// Yang dicek:
// - Skor wajar (bukan selalu 0-0 dan bukan 30-25)
// - Kedua tim seimbang saat taktiknya sama (tidak ada bias sisi lapangan)
// - Taktik benar-benar berpengaruh pada hasil

import { simulateFull } from "../src/sim/match";
import type { Tactics, TeamId } from "../src/sim/types";

const N = Number(process.argv[2] ?? 40);

function run(label: string, tactics?: Partial<Record<TeamId, Tactics>>) {
  const started = performance.now();
  let homeGoals = 0;
  let awayGoals = 0;
  let homeWins = 0;
  let awayWins = 0;
  let draws = 0;
  let shots = 0;
  let passes = 0;
  let steals = 0;
  let saves = 0;
  let possHome = 0;
  let goalless = 0;

  for (let seed = 1; seed <= N; seed++) {
    const s = simulateFull(seed, tactics);
    const h = s.stats.home;
    const a = s.stats.away;
    homeGoals += h.goals;
    awayGoals += a.goals;
    if (h.goals > a.goals) homeWins++;
    else if (a.goals > h.goals) awayWins++;
    else draws++;
    if (h.goals + a.goals === 0) goalless++;
    shots += h.shots + a.shots;
    passes += h.passes + a.passes;
    steals += h.steals + a.steals;
    saves += h.saves + a.saves;
    possHome += h.possession / (h.possession + a.possession);
  }

  const ms = performance.now() - started;
  const f = (n: number) => (n / N).toFixed(1);
  console.log(`\n== ${label} (${N} pertandingan, ${(ms / N).toFixed(0)} ms/pertandingan)`);
  console.log(`   Gol rata-rata  : Home ${f(homeGoals)} - ${f(awayGoals)} Away   (0-0: ${goalless}x)`);
  console.log(`   Hasil          : Home menang ${homeWins}, Away menang ${awayWins}, Seri ${draws}`);
  console.log(`   Per pertandingan: ${f(shots)} tembakan, ${f(passes)} umpan, ${f(steals)} rebutan, ${f(saves)} penyelamatan`);
  console.log(`   Penguasaan Home : ${((possHome / N) * 100).toFixed(0)}%`);
}

run("Taktik sama (harus seimbang)");
run("Home pressing tinggi + garis tinggi vs Away standar", {
  home: { defensiveLine: 0.85, pressing: 0.9, width: 0.5, directness: 0.5 },
});
run("Home bertahan total vs Away standar", {
  home: { defensiveLine: 0.1, pressing: 0.1, width: 0.3, directness: 0.2 },
});
run("Home serangan langsung vs Away standar", {
  home: { defensiveLine: 0.5, pressing: 0.5, width: 0.7, directness: 0.95 },
});
