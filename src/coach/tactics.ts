import type { Tactics } from "@/sim/types";

// Dipakai bersama oleh server (Asisten Pelatih AI) dan browser (tampilan).

export type TacticKey = keyof Tactics;
export const TACTIC_KEYS: TacticKey[] = ["defensiveLine", "pressing", "width", "directness"];

/**
 * AI hanya memilih LEVEL berupa kata; kode yang mengubahnya menjadi angka.
 * Model kecil buruk dalam menentukan angka, tapi cukup baik memilih kategori.
 */
export const LEVELS = {
  "sangat rendah": 0.1,
  rendah: 0.3,
  sedang: 0.5,
  tinggi: 0.72,
  "sangat tinggi": 0.92,
} as const;
export type Level = keyof typeof LEVELS;
export const LEVEL_NAMES = Object.keys(LEVELS) as Level[];

/** Level terdekat untuk sebuah angka (untuk memberi tahu AI kondisi taktik saat ini). */
export function levelOf(value: number): Level {
  let best: Level = "sedang";
  let bestD = Infinity;
  for (const name of LEVEL_NAMES) {
    const d = Math.abs(LEVELS[name] - value);
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

export const TACTIC_INFO: Record<TacticKey, { label: string; low: string; high: string; desc: string }> = {
  defensiveLine: {
    label: "Garis pertahanan",
    low: "dalam",
    high: "tinggi",
    desc: "seberapa maju posisi seluruh tim (rendah = bertahan dekat gawang sendiri, tinggi = berdiri di wilayah lawan)",
  },
  pressing: {
    label: "Pressing",
    low: "menunggu",
    high: "agresif",
    desc: "seberapa agresif merebut bola dari lawan (rendah = menunggu di posisi, tinggi = menekan dengan dua pemain)",
  },
  width: {
    label: "Lebar serangan",
    low: "rapat",
    high: "melebar",
    desc: "seberapa melebar formasi (rendah = rapat lewat tengah, tinggi = memakai sayap/sisi lapangan)",
  },
  directness: {
    label: "Gaya serangan",
    low: "sabar",
    high: "langsung",
    desc: "gaya menyerang (rendah = umpan pendek sabar dan aman, tinggi = umpan langsung ke depan dan berani menembak dari jauh)",
  },
};

export interface OpponentStyle {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  tactics: Tactics;
  /**
   * Penangkal terbaik menurut matriks simulasi (scripts/tactics-matrix.ts,
   * 20 laga per kombinasi). Dipakai agar saran AI berdasar data, bukan tebakan.
   */
  counter: string;
}

/** Gaya main lawan (Rajawali FC), agar keputusan pelatih punya tantangan yang jelas. */
export const OPPONENT_STYLES: OpponentStyle[] = [
  {
    id: "gegenpress",
    name: "Gegenpress",
    emoji: "🔥",
    desc: "Menekan habis-habisan dengan garis pertahanan tinggi",
    tactics: { defensiveLine: 0.85, pressing: 0.92, width: 0.55, directness: 0.6 },
    counter: "serang lewat sayap (lebar serangan tinggi) dan sabar menunggu lawan kelelahan; pressing tinggi mereka menguras stamina",
  },
  {
    id: "parkir-bus",
    name: "Parkir Bus",
    emoji: "🚌",
    desc: "Bertahan sangat dalam dan rapat, menunggu kesempatan",
    tactics: { defensiveLine: 0.1, pressing: 0.15, width: 0.3, directness: 0.45 },
    counter: "tekan habis-habisan dengan garis pertahanan tinggi, atau kuasai bola dengan umpan pendek sabar",
  },
  {
    id: "tiki-taka",
    name: "Tiki-taka",
    emoji: "🎯",
    desc: "Umpan pendek sabar dan menguasai bola",
    tactics: { defensiveLine: 0.6, pressing: 0.6, width: 0.6, directness: 0.15 },
    counter: "serang lewat sayap dan tekan agar mereka tidak nyaman mengalirkan umpan pendek",
  },
  {
    id: "serangan-balik",
    name: "Serangan Balik",
    emoji: "⚡",
    desc: "Bertahan dulu lalu menyerang secepat kilat",
    tactics: { defensiveLine: 0.25, pressing: 0.35, width: 0.5, directness: 0.9 },
    counter: "main seimbang, jangan menaikkan garis pertahanan terlalu tinggi, dan manfaatkan sayap",
  },
];

export const BALANCED: Tactics = { defensiveLine: 0.5, pressing: 0.5, width: 0.5, directness: 0.5 };
