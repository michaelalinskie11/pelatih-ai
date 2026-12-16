// Uji adu penalti: aturan lima tendangan + sudden death, peluang gol yang wajar, dan kiper AI yang
// benar-benar membaca kebiasaan penendang.
//   npx tsx scripts/test-penalty.ts
import { aiAim, guess, nextTeam, resolve, type Shootout, strike, winnerOf, type Zone, zoneOf } from "../src/game/penalty";

let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};
// mulberry32: acak berkualitas yang bisa diulang.
let seed = 7;
const rng = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Peluang gol tendangan AI melawan kiper AI: penalti futsal biasanya sekitar 70-80% masuk.
let goals = 0;
const N = 4000;
for (let i = 0; i < N; i++) {
  const { aim, power } = aiAim(78, rng);
  const ball = strike(aim, power, 78, rng);
  if (resolve(ball, power, guess([], rng).dive, 80, rng) === "gol") goals++;
}
check(goals / N > 0.66 && goals / N < 0.82, `Penalti AI masuk ${Math.round((goals / N) * 100)}%`);

// Tendangan terlalu kencang lebih sering melambung.
const over = (p: number) => Array.from({ length: 2000 }, () => strike({ u: 0.7, v: 0.85 }, p, 75, rng)).filter((b) => b.v > 1.06).length;
check(over(0.98) > over(0.7) * 3, `Tenaga penuh lebih sering melambung (${over(0.98)} vs ${over(0.7)} dari 2000)`);

// Kiper yang menebak benar menyelamatkan lebih banyak.
const saveRate = (dive: Zone) => Array.from({ length: 2000 }, () => resolve({ u: -0.6, v: 0.3 }, 0.7, dive, 80, rng)).filter((o) => o !== "gol").length / 2000;
check(saveRate("kiri") > 0.8 && saveRate("kanan") === 0, `Tebakan benar menyelamatkan (${Math.round(saveRate("kiri") * 100)}%), salah arah tidak`);
check(resolve({ u: 0.85, v: 0.9 }, 0.8, "kanan", 85, rng) === "gol", "Pojok atas tetap gol meski kiper menebak benar");

// Kiper membaca kebiasaan: penendang yang selalu ke kanan makin sering ditebak.
const reads = Array.from({ length: 3000 }, () => guess(["kanan", "kanan", "kanan", "kiri"], rng));
const right = reads.filter((r) => r.dive === "kanan").length / reads.length;
check(right > 0.6 && reads[0].read === "kanan", `Setelah 3 dari 4 ke kanan, kiper menebak kanan ${Math.round(right * 100)}%`);
check(guess(["kiri"], rng).read === null, "Belum menebak pola dari satu tendangan");
check(zoneOf(-0.8) === "kiri" && zoneOf(0.1) === "tengah" && zoneOf(0.5) === "kanan", "Pembagian zona");

// Aturan adu penalti
const play = (results: [boolean, boolean][]) => {
  const s: Shootout = { kicks: [], order: { home: ["h"], away: ["a"] }, keepers: { home: "hk", away: "ak" } };
  for (const [h, a] of results) {
    for (const [team, scored] of [["home", h], ["away", a]] as const) {
      if (nextTeam(s) !== team) return s;
      s.kicks.push({ team, kicker: "x", keeper: "y", aim: { u: 0, v: 0 }, ball: { u: 0, v: 0 }, power: 0.7, dive: "tengah", outcome: scored ? "gol" : "ditepis" });
    }
  }
  return s;
};
const early = play([[true, false], [true, false], [true, false], [true, true], [true, true]]);
check(winnerOf(early) === "home" && early.kicks.length === 6, `Berhenti lebih awal saat tak terkejar (${early.kicks.length} tendangan)`);
const sudden = play([[true, true], [true, true], [true, true], [true, true], [true, true], [true, false]]);
check(winnerOf(sudden) === "home" && sudden.kicks.length === 12, "Sudden death setelah 5-5");
const still = play([[true, true], [true, true], [true, true], [true, true], [true, true], [false, false]]);
check(nextTeam(still) === "home", "Sudden death berlanjut jika sama-sama gagal");

console.log(failed ? `\n${failed} tes gagal` : "\nSemua tes lulus");
process.exit(failed ? 1 : 0);
