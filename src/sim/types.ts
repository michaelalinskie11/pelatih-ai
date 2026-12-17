import type { NeuralAction, NeuralBrain } from "./neural";

// Tipe data simulasi pertandingan.
// Simulasi berjalan di 2D (lapangan datar): x = panjang lapangan, y = lebar.
// Tampilan 3D hanya MEMBACA state ini, tidak pernah mengubahnya.

export interface Vec {
  x: number;
  y: number;
}

export type TeamId = "home" | "away";
export type Role = "GK" | "DEF" | "MID" | "FWD";

/**
 * Parameter taktik satu tim (0..1). Di Fase 2, angka-angka ini akan diisi oleh
 * "Asisten Pelatih" AI dari instruksi berbahasa biasa.
 */
export interface Tactics {
  /** 0 = bertahan dalam dekat gawang sendiri, 1 = garis pertahanan tinggi. */
  defensiveLine: number;
  /** 0 = menunggu di posisi, 1 = menekan pemegang bola dengan agresif. */
  pressing: number;
  /** 0 = rapat ke tengah, 1 = melebar ke sayap. */
  width: number;
  /** 0 = umpan aman pendek, 1 = umpan langsung ke depan / berani menembak. */
  directness: number;
}

export type Foot = "kanan" | "kiri";

/** Atribut pemain 40..99 yang memengaruhi simulasi. 70 = rata-rata. */
export interface Attributes {
  pace: number;
  shooting: number;
  passing: number;
  stamina: number;
  keeping: number;
}

/** Data satu pemain yang diturunkan ke lapangan (dari menu skuad). */
export interface PlayerInput {
  id: string;
  name: string;
  number: number;
  foot: Foot;
  attrs: Attributes;
}

export const AVERAGE_ATTRS: Attributes = { pace: 70, shooting: 70, passing: 70, stamina: 70, keeping: 70 };

export interface Player {
  id: string;
  team: TeamId;
  role: Role;
  number: number;
  name: string;
  foot: Foot;
  attrs: Attributes;
  /** Tendangan terakhir (untuk animasi kaki kiri/kanan di tampilan). */
  lastKick: { t: number; foot: Foot; power: number } | null;
  /** Posisi dasar formasi (koordinat ternormalisasi: x 0 = gawang sendiri .. 1 = gawang lawan, y -1..1). */
  base: Vec;
  pos: Vec;
  vel: Vec;
  /** Arah hadap (radian), untuk tampilan. */
  facing: number;
  /** Detik tersisa sebelum boleh menguasai bola lagi (setelah menendang / direbut). */
  cooldown: number;
  /** Detik tersisa sebelum mengambil keputusan berikutnya saat menguasai bola. */
  thinkTimer: number;
  /** Sudah sampai di tujuan dan berdiri menunggu (baru bergerak lagi jika tujuannya cukup jauh). */
  holding?: boolean;
  /** Stamina 0..1: berkurang saat sprint, pulih saat jogging. Stamina rendah = lebih lambat. */
  stamina: number;
}

export interface Ball {
  pos: Vec;
  vel: Vec;
  /** Ketinggian semu untuk efek tendangan melambung di tampilan 3D (tidak memengaruhi fisika). */
  height: number;
  /** id pemain yang sedang menguasai bola, atau null jika bola bebas. */
  owner: string | null;
  /** id pemain yang terakhir menyentuh bola. */
  lastTouch: string | null;
}

export type MatchEventType = "kickoff" | "pass" | "shot" | "goal" | "steal" | "save" | "sub";

export interface MatchEvent {
  t: number;
  type: MatchEventType;
  team: TeamId;
  player: string;
  /** Pemain kedua yang terlibat (penerima umpan, yang direbut bolanya, dll.). */
  other?: string;
}

export interface TeamStats {
  goals: number;
  shots: number;
  passes: number;
  steals: number;
  saves: number;
  /** Detik menguasai bola. */
  possession: number;
}

export type Phase = "play" | "goal" | "fulltime";

export interface MatchState {
  /** Waktu pertandingan berjalan (detik simulasi). */
  t: number;
  /** Lama pertandingan (detik simulasi; pada kecepatan 1x = detik nyata). */
  duration: number;
  phase: Phase;
  /** Detik tersisa sebelum kickoff ulang setelah gol. */
  phaseTimer: number;
  players: Player[];
  ball: Ball;
  tactics: Record<TeamId, Tactics>;
  stats: Record<TeamId, TeamStats>;
  events: MatchEvent[];
  /** State generator angka acak (agar simulasi bisa diulang persis sama dengan seed yang sama). */
  rng: number;
  /** Tim yang pemain lapangannya digerakkan otak hasil latihan (kosong = otak aturan). */
  neural: Partial<Record<TeamId, NeuralBrain>>;
  /** Aksi otak RL yang sedang berlaku, per indeks pemain, dan hitungan langkah sejak keputusan terakhir. */
  neuralActions: (NeuralAction | undefined)[];
  neuralTick: number;
  /** Tim yang menendang bola saat kickoff berikutnya. */
  kickoffTeam: TeamId;
}
