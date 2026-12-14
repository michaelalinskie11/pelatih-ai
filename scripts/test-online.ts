// Uji kesiapan online: jatah AI, penolakan situs lain, dan jawaban asisten tanpa AI.
import { codeReply } from "../src/coach/codeReply";
import { decideTactics } from "../src/coach/hints";
import { BALANCED, TACTIC_KEYS } from "../src/coach/tactics";
import { fromOtherSite, spend } from "../src/lib/ai/guard";

let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};

const t0 = 1_800_000_000_000;
let ok = 0;
for (let i = 0; i < 40; i++) if (spend("a", t0)) ok++;
check(ok === 15, `Satu pengunjung dibatasi 15 per menit (${ok})`);
check(spend("b", t0), "Pengunjung lain tidak ikut terkena");
check(spend("a", t0 + 60_000), "Jatah kembali di menit berikutnya");
ok = 0;
for (let m = 2; m < 60; m++) for (let i = 0; i < 15; i++) if (spend("a", t0 + m * 60_000)) ok++;
check(ok === 150 - 16, "Jatah harian per pengunjung 150");
ok = 0;
for (let i = 0; i < 300; i++) if (spend(`v${i}`, t0 + 86_400_000, 100)) ok++;
check(ok === 100, "Jatah harian seluruh situs dihormati");

const req = (h: Record<string, string>) => new Request("https://pelatih.example/api/coach", { method: "POST", headers: h });
check(!fromOtherSite(req({ origin: "https://pelatih.example", host: "pelatih.example" })), "Halaman sendiri diterima");
check(fromOtherSite(req({ origin: "https://penumpang.example", host: "pelatih.example" })), "Situs lain ditolak");

const reply = (text: string) => {
  const next = decideTactics(BALANCED, {}, text);
  return codeReply(
    text,
    TACTIC_KEYS.filter((k) => next[k] !== BALANCED[k]).map((key) => ({ key, from: BALANCED[key], to: next[key] })),
  );
};
check(/pressing/i.test(reply("tekan habis-habisan, naikkan garis pertahanan")) && /garis pertahanan/i.test(reply("tekan habis-habisan, naikkan garis pertahanan")), "Tanpa AI: perintah taktik tetap dijalankan dan dilaporkan");
check(/contoh|misalnya/i.test(reply("hajar mereka")), "Tanpa AI: kalimat yang tidak dikenali dibalas dengan contoh");
console.log("   ", reply("serang lewat sayap"));

console.log(failed ? `\n${failed} tes gagal` : "\nSemua tes lulus");
process.exit(failed ? 1 : 0);
