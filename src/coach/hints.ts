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

/** Urutan penting: aturan pertama yang cocok untuk sebuah taktik yang dipakai (negasi lebih dulu). */
const RULES: { pattern: RegExp; effects: Hints }[] = [
  { pattern: /(kurangi|turunkan|kendurkan)\s+pressing|pressing\s+(sedikit\s+|agak\s+)?(dikurangi|diturunkan|dikendurkan)|jangan\s+(terlalu\s+)?menekan/, effects: { pressing: "down" } },
  { pattern: /(naikkan|majukan|tingkatkan)\s+garis|garis\s+(pertahanan\s+)?(tinggi|dinaikkan|dimajukan)|main di wilayah lawan|naik ke depan/, effects: { defensiveLine: "up" } },
  { pattern: /(turunkan|mundurkan)\s+garis|garis\s+(pertahanan\s+)?(rendah|diturunkan|dimundurkan)/, effects: { defensiveLine: "down" } },
  { pattern: /serangan balik|counter/, effects: { directness: "up", defensiveLine: "down", pressing: "down" } },
  { pattern: /parkir bus|bertahan\s+(total|rapat|dalam|saja)|amankan|tahan skor|jaga skor/, effects: { defensiveLine: "down", pressing: "down" } },
  { pattern: /tekan|press|rebut bola|kejar bola/, effects: { pressing: "up" } },
  { pattern: /sayap|melebar|lebar|sisi lapangan|umpan silang|crossing/, effects: { width: "up" } },
  { pattern: /lewat tengah|rapat|menyempit|sempit/, effects: { width: "down" } },
  { pattern: /sabar|kuasai bola|umpan pendek|tiki.?taka|jangan buru|pelan-pelan|tenang/, effects: { directness: "down" } },
  { pattern: /langsung|umpan panjang|tembak|direct|buru-buru|cepat ke depan/, effects: { directness: "up" } },
];

/** Kosakata sepak bola: instruksi tanpa kata-kata ini dianggap tidak berhubungan dengan taktik. */
const FOOTBALL_WORDS =
  /(serang|bertahan|tahan|tekan|bola|umpan|tembak|garis|sayap|lebar|rapat|sabar|gol|lawan|main|formasi|pertahan|maju|mundur|agresif|press|taktik|pemain|kiper|striker|bek|lini|skor|menang|hajar|gas|santai)/;

export function findHints(instruction: string): Hints {
  const text = instruction.toLowerCase();
  const hints: Hints = {};
  for (const rule of RULES) {
    if (!rule.pattern.test(text)) continue;
    for (const [key, dir] of Object.entries(rule.effects) as [TacticKey, Direction][]) {
      if (!hints[key]) hints[key] = dir;
    }
  }
  return hints;
}

export const isAboutFootball = (instruction: string) => FOOTBALL_WORDS.test(instruction.toLowerCase());

/** Satu level di atas / di bawah nilai sekarang. */
function step(current: number, dir: Direction): number {
  const values = LEVEL_NAMES.map((l) => LEVELS[l]);
  if (dir === "up") return values.find((v) => v > current + 0.05) ?? values[values.length - 1];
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
      const agrees = ai !== undefined && (dir === "up" ? ai > current[key] + 0.05 : ai < current[key] - 0.05);
      next[key] = agrees ? ai : step(current[key], dir);
    } else if (!hasHints && ai !== undefined && isAboutFootball(instruction)) {
      // Tidak ada frasa yang dikenali: percayakan pada AI (misalnya "Hajar mereka!").
      next[key] = ai;
    }
  }
  return next;
}
