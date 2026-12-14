// Uji Mode Liga: jadwal, klasemen, satu musim penuh, penyimpanan, dan pemeriksa berita.
import { composeNews, fallbackNews, newsInput, newsProblem, parseNews } from "../src/coach/news";
import { autoKits, bonusOf, createLeague, finishRound, isFinished, simulateOthers, leagueMatchSetup, parseLeague, standings, topScorers } from "../src/game/league";
import { matchInfo } from "../src/game/matchInfo";
import { kitsClash, lineupProblem } from "../src/game/setup";
import { TEAMS, teamById } from "../src/game/teams";

let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};

for (const double of [false, true]) {
  let l = createLeague("cilok", { minutes: 2, double, seed: 77 });
  const pairs = l.fixtures.flat().map((f) => `${f.home}>${f.away}`);
  const meets = new Map<string, number>();
  for (const f of l.fixtures.flat()) {
    const k = [f.home, f.away].sort().join("-");
    meets.set(k, (meets.get(k) ?? 0) + 1);
  }
  check(meets.size === 15 && [...meets.values()].every((n) => n === (double ? 2 : 1)) && new Set(pairs).size === pairs.length, `Jadwal ${double ? 10 : 5} pekan: setiap pasangan bertemu ${double ? "dua kali (kandang & tandang)" : "sekali"}`);
  check(l.fixtures.every((r) => new Set(r.flatMap((f) => [f.home, f.away])).size === 6), "Setiap tim main tepat sekali per pekan");

  let setupsOk = true;
  while (!isFinished(l)) {
    const s = leagueMatchSetup(l)!;
    if (s.home.teamId !== "cilok" || s.away.teamId === "cilok" || lineupProblem(s.home) || lineupProblem(s.away)) setupsOk = false;
    l = finishRound(l, { us: 2, them: 1, scorers: ["cilok-9", "cilok-9", `${s.away.teamId}-9`] });
  }
  check(setupsOk, "Pengaturan laga pengguna selalu valid");
  const t = standings(l.results);
  check(t.every((r) => r.played === l.fixtures.length && r.won + r.drawn + r.lost === r.played), "Jumlah laga tiap tim benar");
  check(t.reduce((s, r) => s + r.gf - r.ga, 0) === 0, "Total selisih gol = 0");
  check(t[0].teamId === "cilok" && t[0].points === l.fixtures.length * 3, "Menang terus = juara");
  const goals = l.results.reduce((s, r) => s + r.hg + r.ag, 0);
  check(goals === l.results.reduce((s, r) => s + r.scorers.length, 0), `Setiap gol punya pencetak (${goals} gol)`);
  const top = topScorers(l.results);
  check(top[0].name === "Lautaro Saustinez" && top[0].goals === l.fixtures.length * 2, "Top skor dihitung benar");
  check(finishRound(l, { us: 1, them: 0, scorers: [] }) === l, "Musim yang selesai tidak bisa ditambah laga");
  check(JSON.stringify(parseLeague(JSON.stringify(l))) === JSON.stringify(l), "Simpan & muat menghasilkan data yang sama");
}
check(parseLeague("{rusak") === null && parseLeague('{"version":9}') === null && parseLeague("null") === null, "Data simpanan rusak diabaikan");

const l0 = createLeague("bakso", { minutes: 2, double: false, seed: 5 });
const mine = { us: 1, them: 1, scorers: [] };
check(JSON.stringify(finishRound(l0, mine)) === JSON.stringify(finishRound(l0, mine)), "Laga tim lain selalu sama untuk benih yang sama");
check(JSON.stringify(finishRound(l0, mine, simulateOthers({ ...l0, lineup: { starters: [], bench: [] } }))) === JSON.stringify(finishRound(l0, mine)), "Hitungan di latar belakang = hitungan langsung");
check(
  TEAMS.every((a) => TEAMS.every((b) => a === b || ((k) => !kitsClash(a.kits[k.home], b.kits[k.away]))(autoKits(a.id, b.id)))),
  "Jersey tidak pernah bentrok untuk semua pasangan tim",
);

// Latihan mingguan
const lt = { ...l0, focus: { 0: "tembakan" as const } };
const trained = matchInfo(leagueMatchSetup(lt)!).home.team.squad;
const plain = teamById("bakso").squad;
check(trained.every((p, i) => p.shooting === Math.min(97, plain[i].shooting + 3) && p.passing === plain[i].passing), "Latihan tembakan menaikkan tembakan saja");
check(matchInfo(leagueMatchSetup(l0)!).home.team.squad.every((p, i) => p.shooting === plain[i].shooting), "Tanpa memilih latihan, kemampuan tidak berubah");
const total = (id: string) => Object.values(bonusOf({ ...l0, round: 4 }, id)).reduce((a, b) => a + b, 0);
check(TEAMS.filter((t) => t.id !== "bakso").every((t) => total(t.id) === 15), "Tiap lawan berlatih setiap pekan dengan porsi yang sama");
check(JSON.stringify(simulateOthers(lt)) === JSON.stringify(simulateOthers(l0)), "Latihan kita tidak mengubah laga tim lain");
const old = JSON.parse(JSON.stringify(l0));
delete old.focus;
check(parseLeague(JSON.stringify(old))?.focus !== undefined, "Simpanan versi lama tetap bisa dilanjutkan");

// Keseimbangan: tidak boleh ada tim yang nyaris selalu juara atau juru kunci.
const champs = new Map<string, number>();
for (let seed = 1; seed <= 12; seed++) {
  let l = createLeague("bakso", { minutes: 2, double: false, seed });
  while (!isFinished(l)) {
    // Tim pengguna ikut disimulasikan dengan meminjam hasil tim AI: cukup skor seri agar netral.
    l = finishRound(l, { us: 1, them: 1, scorers: [] });
  }
  const c = standings(l.results)[0].teamId;
  champs.set(c, (champs.get(c) ?? 0) + 1);
}
console.log("Juara dalam 12 musim:", [...champs].map(([id, n]) => `${teamById(id).name} ${n}`).join(", "));
check([...champs.values()].every((n) => n <= 8), "Tidak ada tim AI yang terlalu dominan");

// Berita
let l = createLeague("rendang", { minutes: 2, double: false, seed: 3 });
const opp = leagueMatchSetup(l)!.away.teamId;
l = finishRound(l, { us: 2, them: 0, scorers: ["rendang-9", "rendang-11"] });
const n = newsInput(l, 0)!;
const other = teamById(opp).name;
const good = "Rendang Madrid tampil meresap sampai lawannya pulang minta tambah nasi.";
check(newsProblem(n, "Rendang Matang Sempurna", good) === null, "Pembuka yang benar diterima");
check(composeNews(n, "Rendang Matang", good).body.includes(`Rendang Madrid menang 2-0 atas ${other}.`), "Fakta selalu ditambahkan kode");
check(newsProblem(n, "Rendang Gosong", "Rendang Madrid kalah dan pulang membawa wajan kosong ke rumah.") !== null, "Hasil terbalik ditolak");
check(newsProblem(n, "Rendang Pesta Gol", "Rendang Madrid mencetak 7 gol dan membuat semua penonton kenyang.") !== null, "Angka karangan ditolak");
check(newsProblem(n, "Rendang Medrid Pedas", good) !== null, "Nama salah eja ditolak");
check(newsProblem(n, "Rendang Juara", good) !== null, "Klaim juara ditolak");
check(newsProblem({ ...n, us: 1, them: 1 }, "Rendang Menang", good) !== null, "Seri tidak boleh disebut menang");
check(fallbackNews({ ...n, round: 5 }).body.includes("keluar sebagai juara") && !fallbackNews(n).body.includes("juara"), "Kata juara hanya muncul di akhir musim");
let linesOk = true;
for (const a of TEAMS)
  for (const b of TEAMS)
    for (const [us, them] of [[2, 0], [1, 1], [0, 1]])
      for (let variant = 0; variant < 8; variant++) {
        const x = fallbackNews({ ...n, teamId: a.id, oppId: b.id, us, them, variant, scorers: [] });
        if (a !== b && (x.body.includes("{") || x.headline.length > 60 || !x.body.includes(`${us}-${them}`))) linesOk = false;
      }
check(linesOk, "Naskah koran lengkap untuk semua tim dan hasil");
for (const [us, them] of [[2, 0], [1, 1], [0, 1]]) {
  let s = createLeague("esteh", { minutes: 2, double: false, seed: 12345 });
  const titles = new Set<string>();
  for (let r = 0; r < 5; r++) {
    s = finishRound(s, { us, them, scorers: [] });
    titles.add(fallbackNews(newsInput(s, r)!).headline);
  }
  check(titles.size === 5, `Judul koran tidak berulang dalam semusim (${us}-${them})`);
}
const p = parseNews('Judul: "Kuah Panas."\nPembuka: Bakso mendidih.');
check(p.headline === "Kuah Panas" && p.intro === "Bakso mendidih.", "Jawaban AI diurai dengan benar");

console.log(failed ? `\n${failed} tes gagal` : "\nSemua tes lulus");
process.exit(failed ? 1 : 0);
