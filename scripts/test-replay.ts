// Uji tayangan ulang: rekaman tidak boleh mengubah laga, dan harus cocok dengan kejadian aslinya.
import { toSpeech } from "../src/coach/voiceLines";
import { SimView } from "../src/components/match/simView";
import { simulateFull } from "../src/sim/match";

let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};

function run(seed: number, skip: boolean) {
  const v = new SimView(seed, { duration: 120 });
  let replays = 0;
  let prev = "off";
  let crossed = 0;
  let longest = 0;
  let len = 0;
  let frozenClock = true;
  let t0 = 0;
  for (let i = 0; i < 60 * 600 && v.state.phase !== "fulltime"; i++) {
    v.advance(1 / 60, 1);
    if (v.replay === "on") {
      if (prev !== "on") {
        replays++;
        len = 0;
        t0 = v.state.t;
      }
      len += 1 / 60;
      longest = Math.max(longest, len);
      if (v.state.t !== t0) frozenClock = false;
      if (skip) v.skipReplay();
    }
    if (prev === "on" && v.replay !== "on") crossed++;
    prev = v.replay;
  }
  return { v, replays, longest, crossed, frozenClock };
}

let goals = 0;
let replays = 0;
let same = true;
let clock = true;
let longest = 0;
for (let seed = 1; seed <= 25; seed++) {
  const r = run(seed, false);
  const plain = simulateFull(seed, { duration: 120 });
  const g = r.v.state.stats.home.goals + r.v.state.stats.away.goals;
  goals += g;
  replays += r.replays;
  longest = Math.max(longest, r.longest);
  clock &&= r.frozenClock;
  same &&= JSON.stringify(r.v.state.stats) === JSON.stringify(plain.stats);
}
check(goals > 0 && replays === goals, `Setiap gol diputar ulang tepat sekali (${replays}/${goals})`);
check(same, "Hasil & statistik laga sama persis dengan simulasi tanpa tayangan ulang");
check(clock, "Jam laga berhenti selama tayangan ulang");
check(longest > 4 && longest < 9, `Durasi wajar (terpanjang ${longest.toFixed(1)} detik)`);
let own = 0;
let wrongTeam = 0;
for (let seed = 1; seed <= 200; seed++) {
  for (const e of simulateFull(seed, { duration: 120 }).events) {
    if (e.type !== "goal") continue;
    if (e.other === "own-goal") own++;
    else if (!e.player.startsWith(e.team)) wrongTeam++;
  }
}
check(wrongTeam === 0, `Pencetak gol selalu dari tim yang mendapat gol (gol bunuh diri: ${own} dalam 200 laga)`);
const skipped = run(3, true);
check(skipped.v.state.phase === "fulltime", "Laga tetap selesai jika tayangan ulang dilewati");

check(toSpeech("GOOOL! Vini Cabe Jr. Skor 1 - 0!") === "Gol! Vini Cabe Junior Skor 1, kosong!", "Teks dirapikan untuk dibacakan");
console.log(failed ? `\n${failed} tes gagal` : "\nSemua tes lulus");
process.exit(failed ? 1 : 0);
