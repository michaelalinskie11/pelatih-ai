// Uji simulasi dengan skuad Liga Jajanan: durasi 2 menit, pengaruh atribut,
// kaki kiri/kanan, dan pergantian pemain.
// Pakai: npx tsx scripts/test-squads.ts

import { createMatch, simulateFull, step, substitute } from "../src/sim/match";
import { AVERAGE_ATTRS, type PlayerInput } from "../src/sim/types";
import { defaultLineup, orderForFormation, TEAMS, toPlayerInput } from "../src/game/teams";

let fail = 0;
const check = (ok: boolean, label: string) => {
  if (!ok) fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}`);
};

function lineupOf(teamIndex: number): PlayerInput[] {
  const team = TEAMS[teamIndex];
  const { starters } = defaultLineup(team);
  return orderForFormation(starters.map((id) => team.squad.find((p) => p.id === id)!)).map(toPlayerInput);
}

// 1) Laga 2 menit dengan skuad sungguhan.
const N = 60;
let goals = 0;
for (let seed = 1; seed <= N; seed++) {
  const s = simulateFull(seed, { duration: 120, lineups: { home: lineupOf(0), away: lineupOf(1) } });
  goals += s.stats.home.goals + s.stats.away.goals;
}
const avgGoals = goals / N;
console.log(`Rata-rata gol per laga 2 menit: ${avgGoals.toFixed(2)}`);
check(avgGoals > 0.8 && avgGoals < 5, "Jumlah gol laga 2 menit wajar (antara 0,8 dan 5)");

// 2) Atribut berpengaruh: tim "bintang" (semua 88) vs tim "lemah" (semua 52), taktik sama.
const team = (value: number): PlayerInput[] =>
  [1, 2, 3, 8, 9].map((n) => ({
    id: `t-${n}`,
    name: `P${n}`,
    number: n,
    foot: "kanan" as const,
    attrs: { pace: value, shooting: value, passing: value, stamina: value, keeping: value },
  }));
let strongWins = 0;
let weakWins = 0;
for (let seed = 1; seed <= 40; seed++) {
  const s = simulateFull(seed * 31, { lineups: { home: team(88), away: team(52) } });
  if (s.stats.home.goals > s.stats.away.goals) strongWins++;
  else if (s.stats.away.goals > s.stats.home.goals) weakWins++;
}
console.log(`Tim bintang menang ${strongWins}x, tim lemah menang ${weakWins}x (40 laga)`);
check(strongWins > weakWins * 2, "Atribut tinggi jelas lebih sering menang");

// 3) Kaki kiri & kanan sama-sama dipakai, kaki terkuat lebih sering.
const kicks = { kanan: 0, kiri: 0 };
const s3 = createMatch(7, { lineups: { home: lineupOf(2), away: lineupOf(3) } });
let lastSeen = new Map<string, number>();
while (s3.phase !== "fulltime") {
  step(s3);
  for (const p of s3.players) {
    if (p.lastKick && lastSeen.get(p.id) !== p.lastKick.t) {
      lastSeen.set(p.id, p.lastKick.t);
      if (p.foot === "kanan") kicks[p.lastKick.foot]++;
    }
  }
}
lastSeen = new Map();
const total = kicks.kanan + kicks.kiri;
console.log(`Pemain berkaki kanan: ${kicks.kanan} tendangan kaki kanan, ${kicks.kiri} kaki kiri`);
check(kicks.kiri > 0 && kicks.kanan > kicks.kiri, "Kedua kaki dipakai, kaki terkuat lebih dominan");
check(total > 50, "Ada cukup banyak tendangan tercatat");

// 4) Pergantian pemain.
const s4 = createMatch(3, { lineups: { home: lineupOf(0), away: lineupOf(1) } });
for (let i = 0; i < 600; i++) step(s4);
const tired = s4.players.find((p) => p.team === "home" && p.role === "FWD")!;
const bench = TEAMS[0].squad.find((p) => p.name === "Ucok Sambal")!;
const before = s4.players.length;
const ok = substitute(s4, tired.id, toPlayerInput(bench));
const incoming = s4.players.find((p) => p.name === "Ucok Sambal");
check(ok && !!incoming, "Pemain cadangan berhasil masuk");
check(s4.players.length === before, "Jumlah pemain di lapangan tetap 10");
check(!s4.players.some((p) => p.id === tired.id), "Pemain yang diganti keluar dari lapangan");
check(incoming?.stamina === 1 && incoming.role === tired.role, "Pemain baru stamina penuh dan menempati posisi yang sama");
check(!substitute(s4, incoming!.id, toPlayerInput(bench)), "Nomor punggung yang sama tidak bisa masuk dua kali");
check(s4.events.some((e) => e.type === "sub"), "Pergantian tercatat sebagai kejadian");
for (let i = 0; i < 600; i++) step(s4);
check(Number.isFinite(s4.ball.pos.x) && s4.players.every((p) => Number.isFinite(p.pos.x)), "Simulasi tetap stabil setelah pergantian");

// 5) Pemain generik tidak berubah (atribut rata-rata = faktor 1).
check(AVERAGE_ATTRS.pace === 70, "Atribut rata-rata = 70");

console.log(fail ? `\n${fail} tes gagal` : "\nSemua tes lulus");
process.exit(fail ? 1 : 0);
