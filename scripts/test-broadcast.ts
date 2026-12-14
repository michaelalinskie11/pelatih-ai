// Uji siaran: setiap baris yang dipilih penata siaran punya naskah dan rekaman, dan komentator
// tidak cerewet atau bisu selama laga sungguhan.
//   npx tsx scripts/test-broadcast.ts
import { existsSync, readFileSync } from "node:fs";
import { SimView } from "../src/components/match/simView";
import { lineById, LINES } from "../src/coach/broadcast";
import { type Cue, Director } from "../src/coach/director";
import { shoutFor, tacticLine } from "../src/coach/shouts";
import { orderForFormation, TEAMS, toPlayerInput } from "../src/game/teams";

let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};

check(new Set(LINES.map((l) => l.id)).size === LINES.length, `ID baris unik (${LINES.length} baris)`);
check(LINES.every((l) => !/\d/.test(l.text)), "Tidak ada angka yang ditulis dengan digit (mesin suara sering salah baca)");

// Laga sungguhan, dibaca lima kali per detik seperti di layar.
const used = new Map<string, number>();
const talk: number[] = [];
let goals = 0;
let goalCalls = 0;
let saves = 0;
let parries = 0;
for (let m = 0; m < 12; m++) {
  const [home, away] = [TEAMS[m % 6], TEAMS[(m + 1 + (m % 4)) % 6]];
  const five = (t: (typeof TEAMS)[0]) => orderForFormation([t.squad.find((p) => p.position === "GK")!, ...t.squad.filter((p) => p.position !== "GK").slice(0, 4)]).map(toPlayerInput);
  const view = new SimView(500 + m, { duration: 120, lineups: { home: five(home), away: five(away) } });
  const director = new Director({ home: home.id, away: away.id }, (id) => `${id.startsWith("home") ? home.id : away.id}/${id.split("-")[1]}`);
  let busyUntil = 0;
  let spoken = 0;
  let seen = 0;
  let parry = -1;
  let clock = 0;
  let priority = 0;
  for (let i = 0; i < 4000; i++) {
    for (let k = 0; k < 12; k++) view.advance(1 / 60, 1);
    clock += 0.2;
    const s = view.state;
    const events = s.events.slice(seen).filter((e) => e.type !== "pass");
    seen = s.events.length;
    const newParry = view.parry && view.parry.t > parry ? view.parry : null;
    if (newParry) {
      parry = newParry.t;
      parries++;
    }
    const cue: Cue | null = director.update(
      { t: s.t, duration: 120, phase: s.phase, replay: view.replay === "on", score: { home: s.stats.home.goals, away: s.stats.away.goals }, events, parry: newParry?.player ?? null, owner: s.ball.owner, possession: { home: s.stats.home.possession, away: s.stats.away.possession }, lowestStamina: 0.8 },
      Math.max(0, clock - busyUntil),
    );
    goals += events.filter((e) => e.type === "goal").length;
    if (cue && (clock >= busyUntil || cue.priority > priority || cue.priority === 2)) {
      const length = cue.ids.reduce((n, id) => n + 0.6 + (lineById(id)?.text.length ?? 0) * 0.065, 0);
      spoken += Math.min(length, 12);
      busyUntil = clock + length;
      priority = cue.priority;
      for (const id of cue.ids) used.set(id, (used.get(id) ?? 0) + 1);
      if (cue.ids.some((id) => /gol[12]$|bunuh-diri$/.test(id) && !id.startsWith("a-"))) goalCalls++;
    }
    if (s.phase === "fulltime" && clock > busyUntil + 1) break;
  }
  saves += view.state.stats.home.saves + view.state.stats.away.saves;
  talk.push(spoken / clock);
}
const unknown = [...used.keys()].filter((id) => !lineById(id));
check(unknown.length === 0, `Semua baris yang dipilih ada naskahnya${unknown.length ? `: ${unknown.slice(0, 5)}` : ""}`);
check(goals > 5 && goalCalls === goals, `Setiap gol diteriakkan (${goalCalls} dari ${goals})`);
const share = talk.reduce((a, b) => a + b, 0) / talk.length;
check(share > 0.3 && share < 0.85, `Komentator bicara ${Math.round(share * 100)}% dari waktu laga`);
check(used.size > 80, `${used.size} baris berbeda terpakai dalam 12 laga`);
check(saves > 0 && parries > 0, `Kiper menangkap (${saves}) dan menepis (${parries})`);

// Teriakan pelatih
const SAY: [string, string][] = [
  ["Tekan habis-habisan, rebut bola secepatnya!", "TEKAN!"],
  ["Amankan hasil, bertahan rapat", "MUNDUR!"],
  ["Serang lewat sayap", "SAYAP!"],
  ["Main sabar, kuasai bola", "TENANG!"],
  ["Serangan balik cepat!", "SERBU!"],
  ["Ganti pemain yang paling capek", "GANTI!"],
  ["jangan terlalu menekan", "MUNDUR!"],
  ["semangat semuanya", "DENGAR!"],
];
for (const [text, word] of SAY) check(shoutFor(text).word === word && !!lineById(shoutFor(text).voice), `"${text}" → ${shoutFor(text).word}`);
for (const key of ["pressing", "defensiveLine", "width", "directness"]) for (const to of [0.9, 0.1]) if (!lineById(tacticLine([{ key, from: 0.5, to }])!)) check(false, `analis menanggapi ${key}`);
check(tacticLine([]) === null, "Analis diam jika taktik tidak berubah");

// Rekaman
if (existsSync("public/suara/index.json")) {
  const index = JSON.parse(readFileSync("public/suara/index.json", "utf8"));
  const missing = LINES.filter((l) => index[l.id]?.[0] !== l.pack);
  check(missing.length === 0, `Semua baris punya rekaman${missing.length ? `, kurang ${missing.length}: ${missing.slice(0, 4).map((l) => l.id)}` : ""}`);
} else check(false, "public/suara/index.json ada");

console.log(failed ? `\n${failed} tes gagal` : "\nSemua tes lulus");
process.exit(failed ? 1 : 0);
