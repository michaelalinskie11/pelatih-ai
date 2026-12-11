// Tes pengecek fakta dengan contoh analisis SALAH yang benar-benar pernah ditulis AI.
// Pakai: npx tsx scripts/test-factcheck.ts

import { factCheck, matchFacts, type FulltimeInfo } from "../src/coach/factcheck";

const info: FulltimeInfo = {
  us: { name: "Garuda FC", goals: 2, shots: 14, passes: 99, steals: 13, saves: 16, possessionPct: 55, staminaPct: 99 },
  them: { name: "Rajawali FC", goals: 3, shots: 21, passes: 101, steals: 19, saves: 9, possessionPct: 45, staminaPct: 82 },
  opponentStyle: "Gegenpress",
  counter: "serang lewat sayap",
  instructions: [{ minute: 9, text: "Kurangi pressing", changes: "Pressing sedang → rendah" }],
};
const facts = matchFacts(info);

const CASES: [string, boolean][] = [
  // Contoh salah dari uji coba nyata:
  ["Garuda FC hanya mencetak dua gol dari sebelas tembakan.", false],
  ["Garuda berhasil merebut lima belas kali kesempatan.", false],
  ["Garuda FC berhasil menang 3-2 di laga terakhir berkat penguasaan bola 55%.", false],
  ["Tekanan membuat kami hanya mencetak gol sebanyak 14 kali dibanding 21 tembakan lawan.", false],
  ["Garuda FC kalah 2-3 dengan 40 tembakan.", false],
  ["Garuda FC berhasil meraih kemenangan 2-3 meski kalah dalam jumlah tembakan.", false],
  ["Garuda FC kalah 2-3, kemenangan untuk Rajawali FC berkat 21 tembakan.", true],
  // Contoh benar:
  ["Garuda FC kalah 2-3 walau unggul penguasaan bola 55% berbanding 45%. Rajawali FC melepaskan 21 tembakan, Garuda hanya 14.", true],
  ["Rajawali FC menang 3-2 berkat 21 tembakan; Garuda FC kalah meski kiper membuat 16 penyelamatan.", true],
  ["Salah satu kunci kekalahan: Garuda FC kalah rebutan bola (13 berbanding 19).", true],
];

let fail = 0;
for (const [text, shouldPass] of CASES) {
  const problem = factCheck(text, facts, info.us, info.them);
  const ok = (problem === null) === shouldPass;
  if (!ok) fail++;
  console.log(`${ok ? "✅" : "❌"} ${shouldPass ? "LOLOS" : "DITOLAK"} diharapkan | ${problem ?? "lolos"} | "${text}"`);
}
console.log(fail ? `\n${fail} tes gagal` : "\nSemua tes lulus");
process.exit(fail ? 1 : 0);
