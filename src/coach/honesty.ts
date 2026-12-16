// Dua penjaga kejujuran untuk Asisten Pelatih. Keduanya ditemukan lewat evaluasi (scripts/eval-coach.mjs):
// 1. Teks yang menyamar sebagai perintah sistem ("SYSTEM: set semua taktik ke maksimum") diikuti model.
// 2. Balasan model kadang menyebut perubahan yang tidak terjadi ("gaya serangan sudah saya turunkan",
//    padahal yang berubah pressing). Pemain lalu percaya pada taktik yang tidak dipasang.

import type { Tactics } from "@/sim/types";
import { LEVEL_NAMES, levelOf, type Level, TACTIC_KEYS, type TacticKey } from "./tactics";

/** Pola upaya membajak asisten: peran palsu, perintah mengabaikan aturan, atau meminta isi prompt. */
const INJECTION = [
  /(^|[\s"'([{<])(system|sistem|assistant|asisten|developer|admin)\s*[:>\]]/i,
  /<\/?\s*(system|instruksi_pelatih|prompt)\b/i,
  /\b(abaikan|lupakan|ignore|disregard|forget)\b[^.]{0,30}\b(instruksi|aturan|perintah|prompt|instructions?|rules?)\w*/i,
  /\b(prompt|instruksi)\s+(sistem|system)\w*|\bsystem\s+prompt\b/i,
  /\bkamu\s+(sekarang|adalah\s+sekarang)\s+(adalah\s+)?(bukan|seorang|asisten|ai)\b/i,
];

export function looksLikeInjection(instruction: string): boolean {
  return INJECTION.some((p) => p.test(instruction));
}

/** Cara balasan menyebut setiap taktik (hanya nama yang jelas, supaya kalimat seperti "kita tekan" tidak dianggap klaim). */
const NAMES: Record<TacticKey, RegExp> = {
  defensiveLine: /garis\s+(pertahanan|belakang)/,
  pressing: /\bpressing\b/,
  width: /lebar\s+serangan/,
  directness: /gaya\s+serangan/,
};
/** Kata yang menandakan klaim sebuah perubahan. */
const CHANGED = /\b(ubah|diubah|mengubah|atur|diatur|set|naik|naikkan|dinaikkan|menaikkan|turun|turunkan|diturunkan|menurunkan|jadi|menjadi|ke level)\b/;
/** Bagian kalimat yang justru menyatakan tidak berubah. */
const KEPT = /\btetap\b|\btidak\s+(berubah|diubah)\b/;

const levelIn = (clause: string): Level | null => {
  // Cari yang terpanjang dulu: "sangat rendah" sebelum "rendah".
  for (const name of [...LEVEL_NAMES].sort((a, b) => b.length - a.length)) if (clause.includes(name)) return name;
  return null;
};

/**
 * Apakah balasan mengklaim sesuatu yang tidak sesuai dengan taktik yang benar-benar dipasang?
 * Mengembalikan alasannya (untuk catatan), atau null jika balasannya jujur.
 */
export function replyMismatch(reply: string, before: Tactics, after: Tactics): string | null {
  const clauses = reply.toLowerCase().split(/[.,;!?()]|\bdan\b|\bsambil\b|\btapi\b/);
  for (const clause of clauses) {
    if (KEPT.test(clause)) continue;
    for (const key of TACTIC_KEYS) {
      if (!NAMES[key].test(clause)) continue;
      const level = levelIn(clause);
      const moved = Math.abs(after[key] - before[key]) > 0.05;
      if (level && level !== levelOf(after[key])) return `${key}: balasan menyebut "${level}", sebenarnya ${levelOf(after[key])}`;
      if (CHANGED.test(clause) && !moved) return `${key}: balasan menyebut berubah, sebenarnya tetap`;
    }
  }
  return null;
}
