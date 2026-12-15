// Uji konferensi pers: pertanyaan hanya membahas hal yang benar-benar terjadi.
//   npx tsx scripts/test-press.ts
import { type PressFacts, pressHeadline, pressQuestions } from "../src/coach/press";

let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};
const base: PressFacts = { us: { id: "bakso", name: "Bakso München", short: "BAK" }, them: { name: "Rendang Madrid" }, score: { us: 2, them: 1 }, instruction: null, timeout: null, star: null, possession: 55, shots: 8, opponentStyle: "Gegenpress", seed: 4 };

const win = pressQuestions(base);
check(win.length === 3 && win.every((q) => q.answers.length === 3), "Tiga pertanyaan, masing-masing tiga jawaban");
check(win[0].text.includes("Kemenangan 2-1"), `Menang disebut menang: "${win[0].text}"`);
check(pressQuestions({ ...base, score: { us: 0, them: 3 } })[0].text.includes("kalah 0-3"), "Kalah disebut kalah");
check(pressQuestions({ ...base, score: { us: 1, them: 1 } })[0].text.includes("Imbang 1-1"), "Seri disebut imbang");
check(win[1].text.includes("nyaris tidak memberi instruksi"), "Tanpa instruksi, wartawan menanyakannya");
check(pressQuestions({ ...base, instruction: { minute: 2, text: "Serang lewat sayap" } })[1].text.includes('"Serang lewat sayap"'), "Instruksi yang diberikan dikutip persis");
check(pressQuestions({ ...base, instruction: { minute: 1, text: "tekan" }, timeout: { minute: 2, plan: "Tutup sayap kiri" } })[1].text.includes("Tutup sayap kiri"), "Time-out lebih diutamakan daripada instruksi biasa");
check(pressQuestions({ ...base, star: { name: "Harry Kuah", ours: true, desc: "2 gol" } })[2].text.includes("Harry Kuah"), "Pemain terbaik kita ditanyakan");
check(!pressQuestions({ ...base, star: { name: "Kylian Mbapedas", ours: false, desc: "2 gol" } })[2].text.includes("Mbapedas"), "Pemain terbaik lawan tidak dipuji sebagai pemain kita");
check(new Set([0, 1, 2, 3, 4, 5].map((s) => pressQuestions({ ...base, seed: s })[0].reporter)).size > 2, "Wartawannya bergantian");
check(pressHeadline(base, ["bercanda", "bercanda", "rendah hati"]).length > 10, `Judul koran: ${pressHeadline(base, ["bercanda", "bercanda", "rendah hati"])}`);
const all = [win, pressQuestions({ ...base, score: { us: 0, them: 2 } }), pressQuestions({ ...base, score: { us: 1, them: 1 }, possession: 30 })].flat();
check(all.every((q) => q.answers.every((a) => a.text.length > 20 && a.text.length < 160)), "Semua jawaban berpanjang wajar");
console.log(failed ? `\n${failed} tes gagal` : "\nSemua tes lulus");
process.exit(failed ? 1 : 0);
