// Uji time-out: catatan laga masuk akal dan setiap rencana bisa dijalankan.
//   npx tsx scripts/test-timeout.ts
import { SimView } from "../src/components/match/simView";
import { adviseTimeout, type Lane } from "../src/coach/timeout";
import { OPPONENT_STYLES } from "../src/coach/tactics";
import { orderForFormation, TEAMS, toPlayerInput } from "../src/game/teams";

let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};
const five = (t: (typeof TEAMS)[0]) => orderForFormation([t.squad.find((p) => p.position === "GK")!, ...t.squad.filter((p) => p.position !== "GK").slice(0, 4)]).map(toPlayerInput);

function play(seed: number, style: string, wing?: number) {
  const view = new SimView(seed, { duration: 120, tactics: { away: { ...OPPONENT_STYLES.find((s) => s.id === style)!.tactics, ...(wing !== undefined ? { width: wing } : {}) } }, lineups: { home: five(TEAMS[0]), away: five(TEAMS[1]) } });
  for (let i = 0; i < 60 * 70; i++) view.advance(1 / 60, 1);
  const s = view.state;
  return {
    view,
    advice: adviseTimeout({
      t: s.t,
      duration: 120,
      score: { us: s.stats.home.goals, them: s.stats.away.goals },
      tactics: s.tactics.home,
      opponentStyle: style,
      shotsAgainst: view.shots.filter((x) => x.team === "away"),
      shotsFor: view.shots.filter((x) => x.team === "home"),
      dangerTime: view.danger.home,
      possession: { us: s.stats.home.possession, them: s.stats.away.possession },
      steals: { us: s.stats.home.steals, them: s.stats.away.steals },
      players: s.players.filter((p) => p.team === "home").map((p) => ({ id: p.id, name: p.name, number: p.number, role: p.role, stamina: p.stamina, x: p.pos.x, y: p.pos.y })),
    }),
  };
}

const { view, advice } = play(11, "gegenpress");
const d = view.danger.home;
check(d.kiri + d.tengah + d.kanan > 3, `Lawan tercatat menyerang di separuh lapangan kita (${(d.kiri + d.tengah + d.kanan).toFixed(0)} detik)`);
check(view.shots.length > 0 && view.shots.every((s) => Math.abs(s.x) < 21 && Math.abs(s.y) < 13), `Posisi ${view.shots.length} tembakan tercatat di dalam lapangan`);
check(view.shots.filter((s) => s.team === "away").every((s) => s.x < 6), "Tembakan lawan datang dari separuh lapangan kita");
check(advice.plans.length === 3, `Selalu tiga rencana (${advice.plans.map((p) => p.title).join(" | ")})`);
check(advice.findings.length >= 1 && advice.findings.length <= 4, `Temuan: ${advice.findings.map((f) => f.text).join(" / ")}`);
check(advice.plans.every((p) => Object.values(p.tactics).every((v) => v >= 0 && v <= 1)), "Semua taktik rencana dalam batas 0..1");
check(new Set(advice.plans.map((p) => p.id)).size === 3, "Rencananya berbeda-beda");

// Sayap yang paling sering dipakai lawan harus ketemu.
let found = 0;
let tries = 0;
for (let seed = 1; seed <= 12; seed++) {
  const r = play(seed, "tiki-taka", 1);
  const lane = r.advice.findings.find((f) => f.lane)?.lane as Lane | undefined;
  if (!lane) continue;
  tries++;
  const dd = r.view.danger.home;
  if (dd[lane] >= Math.max(dd.kiri, dd.tengah, dd.kanan)) found++;
}
check(tries > 0 && found === tries, `Jalur bahaya yang disebut memang yang terbanyak (${found}/${tries})`);

// Time-out membekukan laga dan hanya sekali.
const v2 = play(5, "parkir-bus").view;
const t0 = v2.state.t;
check(v2.callTimeout("home"), "Time-out bisa diminta");
for (let i = 0; i < 300; i++) v2.advance(1 / 60, 1);
check(v2.state.t === t0 && (v2.timeout ?? 0) > 4.9, "Laga membeku selama time-out");
v2.endTimeout();
for (let i = 0; i < 60; i++) v2.advance(1 / 60, 1);
check(v2.state.t > t0, "Laga berlanjut setelah time-out");
check(!v2.callTimeout("home"), "Time-out hanya sekali per laga");

console.log(failed ? `\n${failed} tes gagal` : "\nSemua tes lulus");
process.exit(failed ? 1 : 0);
