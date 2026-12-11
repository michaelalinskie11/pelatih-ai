// Tes pengurai perintah ganti pemain (tanpa AI).
// Pakai: npx tsx scripts/test-subs.ts

import { parseSubCommand } from "../src/game/matchInfo";

const CASES: [string, ReturnType<typeof parseSubCommand>][] = [
  ["ganti nomor 9", { outNumber: 9, inNumber: undefined }],
  ["Ganti 9 dengan 7", { outNumber: 9, inNumber: 7 }],
  ["tukar no. 4 sama nomor 12", { outNumber: 4, inNumber: 12 }],
  ["keluarkan #8, masukkan 6", { outNumber: 8, inNumber: 6 }],
  ["ganti pemain yang paling capek", { outNumber: "capek", inNumber: undefined }],
  ["ganti yang capek dengan nomor 7", { outNumber: "capek", inNumber: 7 }],
  ["Pemain mulai capek, kurangi pressing", null],
  ["Tekan habis-habisan!", null],
];

let fail = 0;
for (const [text, expected] of CASES) {
  const got = parseSubCommand(text);
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) fail++;
  console.log(`${ok ? "✅" : "❌"} "${text}" → ${JSON.stringify(got)}${ok ? "" : ` (harapan ${JSON.stringify(expected)})`}`);
}
console.log(fail ? `\n${fail} tes gagal` : "\nSemua tes lulus");
process.exit(fail ? 1 : 0);
