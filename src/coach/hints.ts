import type { Tactics } from "@/sim/types";
import { LEVEL_NAMES, LEVELS, type TacticKey, TACTIC_KEYS } from "./tactics";

/**
 * Pemahaman instruksi secara hibrida:
 * - KODE mengenali frasa yang jelas dan menentukan ARAH perubahan (naik/turun).
 * - AI menentukan BESARNYA perubahan dan menulis balasan yang natural.
 * - Jika tidak ada frasa yang dikenali, keputusan diserahkan ke AI
 *   (hanya jika instruksinya memang tentang sepak bola).
 *
 * Alasannya: evaluasi menunjukkan model kecil sering menulis balasan yang benar
 * ("kita main sabar") tapi mengisi kolom JSON yang salah, atau mengubah hal yang
 * tidak diminta.
 */

export type Direction = "up" | "down";
export type Hints = Partial<Record<TacticKey, Direction>>;

/** Urutan penting: aturan pertama yang cocok untuk sebuah taktik yang dipakai (frasa khusus lebih dulu). */
const RULES: { pattern: RegExp; effects: Hints }[] = [
  // Frasa yang sudah mengandung arahnya sendiri (termasuk yang berbentuk negasi).
  {
    pattern: /jangan\s+(kasih|beri)\s+(napas|nafas|ruang)|pepet|gas\s*pol/,
    effects: { pressing: "up" },
  },
  {
    pattern:
      /(kurangi|turunkan|kendurkan)\s+pressing|pressing\s+(\S+\s+)?(dikurangi|diturunkan|dikendurkan|kurangi|turunkan)|jangan\s+(terlalu\s+)?menekan|hemat\s+tenaga/,
    effects: { pressing: "down" },
  },
  {
    pattern:
      /(naikkan|majukan|tingkatkan)\s+garis|garis\s+(pertahanan\s+)?(tinggi|dinaikkan|dimajukan)|main di wilayah lawan|main\s+(lebih\s+)?tinggi|naik ke depan/,
    effects: { defensiveLine: "up" },
  },
  {
    pattern:
      /(turunkan|mundurkan)\s+(garis|pertahanan)|garis\s+(pertahanan\s+)?(rendah|diturunkan|dimundurkan)|garis\S*\s+kejauhan/,
    effects: { defensiveLine: "down" },
  },
  {
    pattern: /serangan balik|counter/,
    effects: { directness: "up", defensiveLine: "down", pressing: "down" },
  },
  {
    pattern:
      /parkir bus|bertahan\s+(total|rapat|dalam|saja)|amankan|tahan skor|jaga (skor|keunggulan|hasil)|pertahankan (skor|keunggulan)/,
    effects: { defensiveLine: "down", pressing: "down" },
  },
  {
    pattern:
      /(harus|butuh|kejar)\s+(cetak\s+)?gol|semua\s+(maju|naik|menyerang)/,
    effects: { pressing: "up", defensiveLine: "up" },
  },
  {
    pattern: /lawan\s+(mulai\s+|sudah\s+)?(capek|lelah)/,
    effects: { pressing: "up" },
  },
  {
    pattern: /jangan buru|pelan-pelan|tiki.?taka/,
    effects: { directness: "down" },
  },
  // Kata perintah biasa: arahnya dibalik jika didahului "jangan", "berhenti", "tidak usah", dan sejenisnya.
  { pattern: /tekan|press|rebut bola|kejar bola/, effects: { pressing: "up" } },
  { pattern: /\bmundur\b|\bbertahan\b/, effects: { defensiveLine: "down" } },
  { pattern: /\bmaju\b/, effects: { defensiveLine: "up" } },
  {
    pattern: /sayap|melebar|lebar|sisi lapangan|umpan silang|crossing/,
    effects: { width: "up" },
  },
  {
    pattern: /lewat tengah|di tengah|rapat|menyempit|sempit/,
    effects: { width: "down" },
  },
  {
    pattern:
      /sabar|kuasai bola|(umpan|oper)\S*\s+(\S+\s+)?pendek|santai|tenang/,
    effects: { directness: "down" },
  },
  {
    pattern:
      /langsung|(umpan|bola)\s+panjang|tembak|direct|buru-buru|cepat ke depan|buang\s+(bola\s+)?jauh/,
    effects: { directness: "up" },
  },
];

/** Kata yang membalik arah perintah sesudahnya (paling jauh dua kata di depannya). */
const NEGATION =
  /\b(jangan|berhenti|stop|tidak usah|tidak perlu|tak usah|bukan)\b(\s+\S+){0,2}\s*$/;

/** Singkatan dan bahasa gaul yang sering dipakai saat mengetik cepat. */
const SLANG: [RegExp, string][] = [
  [/\b(\w+)2\b/g, "$1 $1"], // santai2 -> santai santai
  [/\bjgn\b/g, "jangan"],
  [/\btrs\b/g, "terus"],
  [/\b(gak|ga|gk|nggak|enggak)\b/g, "tidak"],
  [/\baja\b/g, "saja"],
  [/\bdikit\b/g, "sedikit"],
  [/\bturunin\b/g, "turunkan"],
  [/\bnaikin\b/g, "naikkan"],
  [/\bpresing\b/g, "pressing"],
  [/\bmaen\b/g, "main"],
  [/\bbiarin\b/g, "biarkan"],
];

export function normalize(instruction: string): string {
  return SLANG.reduce(
    (t, [pattern, to]) => t.replace(pattern, to),
    instruction.toLowerCase(),
  );
}

/** Indeks aturan pertama yang berupa kata perintah biasa (boleh dinegasikan). */
const PLAIN_FROM = RULES.findIndex((r) => r.pattern.source.startsWith("tekan"));

const flip = (d: Direction): Direction => (d === "up" ? "down" : "up");

/** Kosakata sepak bola: instruksi tanpa kata-kata ini dianggap tidak berhubungan dengan taktik. */
const FOOTBALL_WORDS =
  /(serang|bertahan|tahan|tekan|bola|umpan|oper|tembak|garis|sayap|lebar|rapat|sabar|gol|lawan|main|formasi|pertahan|maju|mundur|agresif|press|pepet|taktik|pemain|kiper|striker|bek|lini|skor|menang|hajar|gas|santai)/;

export function findHints(instruction: string): Hints {
  const text = normalize(instruction);
  const hints: Hints = {};
  RULES.forEach((rule, i) => {
    const match = rule.pattern.exec(text);
    if (!match) return;
    // Aturan khusus di atas sudah memuat arahnya; kata perintah biasa bisa dinegasikan.
    const negated =
      i >= PLAIN_FROM && NEGATION.test(text.slice(0, match.index));
    for (const [key, dir] of Object.entries(rule.effects) as [
      TacticKey,
      Direction,
    ][]) {
      if (!hints[key]) hints[key] = negated ? flip(dir) : dir;
    }
  });
  return hints;
}

export const isAboutFootball = (instruction: string) =>
  FOOTBALL_WORDS.test(normalize(instruction));

/** Satu level di atas / di bawah nilai sekarang. */
function step(current: number, dir: Direction): number {
  const values = LEVEL_NAMES.map((l) => LEVELS[l]);
  if (dir === "up")
    return values.find((v) => v > current + 0.05) ?? values[values.length - 1];
  return [...values].reverse().find((v) => v < current - 0.05) ?? values[0];
}

/**
 * Gabungkan arah dari kode dengan besaran dari AI.
 * `aiValues` = angka yang dipilih AI per taktik (undefined = "tetap").
 */
export function decideTactics(
  current: Tactics,
  aiValues: Partial<Record<TacticKey, number>>,
  instruction: string,
): Tactics {
  const hints = findHints(instruction);
  const next = { ...current };
  const hasHints = Object.keys(hints).length > 0;

  for (const key of TACTIC_KEYS) {
    const dir = hints[key];
    const ai = aiValues[key];
    if (dir) {
      // Pakai besaran dari AI jika arahnya sesuai, jika tidak geser satu level.
      const agrees =
        ai !== undefined &&
        (dir === "up" ? ai > current[key] + 0.05 : ai < current[key] - 0.05);
      next[key] = agrees ? ai : step(current[key], dir);
    } else if (!hasHints && ai !== undefined && isAboutFootball(instruction)) {
      // Tidak ada frasa yang dikenali: percayakan pada AI (misalnya "Hajar mereka!").
      next[key] = ai;
    }
  }
  return next;
}
