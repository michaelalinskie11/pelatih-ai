// Cara atribut pemain (40..99, rata-rata 70) memengaruhi simulasi.
// Semua faktor bernilai 1,0 untuk atribut 70, sehingga pemain generik tidak berubah.

import type { Attributes } from "./types";

const centered = (value: number) => (value - 70) / 30; // 40 → -1, 70 → 0, 100 → +1

/** Kecepatan lari maksimum: ±12%. */
export const paceFactor = (a: Attributes) => 1 + centered(a.pace) * 0.12;

/** Seberapa cepat stamina terkuras saat sprint: atribut stamina tinggi = lebih awet. */
export const staminaDrainFactor = (a: Attributes) => 1 - centered(a.stamina) * 0.35;

/** Pengali kesalahan arah tembakan: tembakan bagus = lebih akurat. */
export const shotErrorFactor = (a: Attributes) => 1 - centered(a.shooting) * 0.5;

/** Pengali kekuatan tembakan: ±10%. */
export const shotPowerFactor = (a: Attributes) => 1 + centered(a.shooting) * 0.1;

/** Pengali kesalahan arah umpan. */
export const passErrorFactor = (a: Attributes) => 1 - centered(a.passing) * 0.5;
/** Pemain dengan umpan bagus juga lebih jarang gagal menerima bola kencang. */
export const firstTouchFactor = (a: Attributes) => 1 - centered(a.passing) * 0.35;

/** Tambahan jangkauan kiper (meter). */
export const keeperReachBonus = (a: Attributes) => centered(a.keeping) * 0.2;

/** Tambahan peluang kiper menangkap tembakan keras. */
export const keeperCatchBonus = (a: Attributes) => centered(a.keeping) * 0.15;
