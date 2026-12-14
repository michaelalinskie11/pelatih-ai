// Penampilan pemain: kepala (dari 14 orang berbeda), sepatu, dan tinggi badan.
// Pemain yang sama selalu tampil sama, dan satu tim tidak punya dua wajah kembar.

import { TEAMS } from "@/game/teams";

/** Warna kulit tiap kepala, diukur dari tekstur lehernya (scripts/assets/build-textures.py). */
export const HEAD_SKINS = ["#d39679", "#cb8d5f", "#dda383", "#c88c71", "#ba9278", "#c29376", "#c18760", "#af8164", "#c19575", "#bb814d", "#53301e", "#d0a281", "#b1765a", "#794e34"];
/** Kepala yang punya helai rambut transparan terpisah. */
export const HEADS_WITH_HAIR = new Set([1, 4, 5, 6, 7, 8, 9]);

const BOOTS = ["#f4f4f4", "#ff5a1f", "#c8ff2e", "#1c1c1f", "#19d3ff", "#ff2e7e", "#ffd21f"];

export interface Appearance {
  head: number;
  skin: string;
  boots: string;
  /** Skala tinggi badan (1 = 180 cm). */
  height: number;
}

/** Hash string sederhana (FNV-1a) → angka acak yang tetap. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function appearanceFor(playerId: string): Appearance {
  const h = hash(playerId);
  const team = TEAMS.findIndex((t) => playerId.startsWith(`${t.id}-`));
  const slot = team < 0 ? -1 : TEAMS[team].squad.findIndex((p) => p.id === playerId);
  const head = (slot < 0 ? h : team * 5 + slot) % HEAD_SKINS.length;
  return { head, skin: HEAD_SKINS[head], boots: BOOTS[(h >>> 5) % BOOTS.length], height: 0.965 + ((h >>> 9) % 100) / 1250 };
}
