// Adu penalti setelah laga seri. Murni logika: siapa menendang, hasil tendangan, dan kiper AI yang
// membaca kebiasaan penendang manusia. Tampilannya ada di simView (pose) dan PenaltyPanel (kontrol).
// Koordinat gawang: u = -1 (tiang kiri dilihat penendang) .. 1 (tiang kanan), v = 0 (tanah) .. 1 (mistar).

import type { TeamId } from "@/sim/types";

export type Zone = "kiri" | "tengah" | "kanan";
export const ZONE_U: Record<Zone, number> = {
  kiri: -0.62,
  tengah: 0,
  kanan: 0.62,
};
export const zoneOf = (u: number): Zone =>
  u < -0.3 ? "kiri" : u > 0.3 ? "kanan" : "tengah";

export type Outcome = "gol" | "ditangkap" | "ditepis" | "melebar" | "tiang";

export interface Kick {
  team: TeamId;
  /** ID pemain simulasi penendang dan kiper. */
  kicker: string;
  keeper: string;
  /** Titik yang dibidik dan titik yang benar-benar dituju bola. */
  aim: { u: number; v: number };
  ball: { u: number; v: number };
  power: number;
  dive: Zone;
  outcome: Outcome;
}

/** Acak yang bisa diulang (untuk uji) atau Math.random. */
export type Rng = () => number;
const gauss = (rng: Rng) =>
  Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) *
  Math.cos(2 * Math.PI * rng());

/** Meleset dari bidikan: makin kencang makin liar dan cenderung naik; penembak jago lebih presisi. */
export function strike(
  aim: { u: number; v: number },
  power: number,
  shooting: number,
  rng: Rng,
): { u: number; v: number } {
  const skill = Math.max(0.55, Math.min(1.25, 1.6 - shooting / 100));
  const wild = (0.05 + Math.max(0, power - 0.82) * 0.9) * skill;
  const rise = Math.max(0, power - 0.82) * 1.5;
  return {
    u: aim.u + gauss(rng) * wild,
    v: Math.max(
      0.02,
      aim.v + Math.abs(gauss(rng)) * wild * 0.6 + rise * (0.5 + rng() * 0.5),
    ),
  };
}

/** Hasil tendangan setelah bola dan kiper bergerak. */
export function resolve(
  ball: { u: number; v: number },
  power: number,
  dive: Zone,
  keeping: number,
  rng: Rng,
): Outcome {
  const edgeU = Math.abs(ball.u);
  if (edgeU > 1.05 || ball.v > 1.06) return "melebar";
  if ((edgeU > 0.96 && edgeU <= 1.05) || (ball.v > 0.96 && ball.v <= 1.06))
    return rng() < 0.55 ? "tiang" : edgeU > 1 || ball.v > 1 ? "melebar" : "gol";
  // Jangkauan kiper dalam satuan lebar gawang. Bola pelan lebih mudah, bola di pojok atas paling sulit.
  const reach =
    (0.12 + keeping / 400) * (power < 0.45 ? 1.35 : power > 0.85 ? 0.78 : 1);
  const top = dive === "tengah" ? 0.78 : 0.72;
  const near = Math.abs(ball.u - ZONE_U[dive]);
  if (near > reach || ball.v > top + (reach - near) * 0.4) return "gol";
  return near < reach * 0.45 && rng() < 0.6 ? "ditangkap" : "ditepis";
}

/**
 * Kiper AI menebak arah. Awalnya acak, lalu makin condong ke
 * arah yang paling sering dipilih penendang manusia: AI membaca kebiasaanmu.
 */
export function guess(
  history: Zone[],
  rng: Rng,
): { dive: Zone; read: Zone | null; confidence: number } {
  const zones: Zone[] = ["kiri", "tengah", "kanan"];
  const weight: Record<Zone, number> = { kiri: 1, tengah: 0.9, kanan: 1 };
  let read: Zone | null = null;
  let confidence = 0;
  if (history.length >= 2) {
    const count = (z: Zone) => history.filter((h) => h === z).length;
    read = zones.reduce((a, b) => (count(b) > count(a) ? b : a));
    confidence = count(read) / history.length;
    if (confidence >= 0.5) weight[read] += 3 * confidence;
    else read = null;
  }
  const total = zones.reduce((s, z) => s + weight[z], 0);
  let r = rng() * total;
  for (const z of zones)
    if ((r -= weight[z]) <= 0) return { dive: z, read, confidence };
  return { dive: "kanan", read, confidence };
}

/** Penendang AI: memilih pojok dan tenaga, dengan sedikit gaya pribadi. */
export function aiAim(
  shooting: number,
  rng: Rng,
): { aim: { u: number; v: number }; power: number } {
  const side = rng();
  const u =
    side < 0.42
      ? -0.55 - rng() * 0.33
      : side < 0.84
        ? 0.55 + rng() * 0.33
        : (rng() - 0.5) * 0.4;
  return {
    aim: { u, v: 0.15 + rng() * (shooting > 80 ? 0.75 : 0.55) },
    power: 0.62 + rng() * 0.24,
  };
}

export interface Shootout {
  kicks: Kick[];
  /** Urutan penendang tiap tim (ID simulasi). */
  order: Record<TeamId, string[]>;
  keepers: Record<TeamId, string>;
}

export const goalsOf = (s: Shootout, team: TeamId) =>
  s.kicks.filter((k) => k.team === team && k.outcome === "gol").length;
export const takenBy = (s: Shootout, team: TeamId) =>
  s.kicks.filter((k) => k.team === team).length;

/** Tim yang menendang berikutnya, atau null jika pemenangnya sudah pasti. Tuan rumah menendang lebih dulu. */
export function nextTeam(s: Shootout): TeamId | null {
  const [h, a] = [goalsOf(s, "home"), goalsOf(s, "away")];
  const [th, ta] = [takenBy(s, "home"), takenBy(s, "away")];
  if (th <= 5 && ta <= 5) {
    // Lima tendangan pertama: berhenti begitu satu tim tidak mungkin lagi menyusul.
    if (h > a + (5 - ta)) return null;
    if (a > h + (5 - th)) return null;
    if (th === 5 && ta === 5) return h === a ? "home" : null;
  } else if (th === ta && h !== a) return null; // sudden death: setelah sepasang tendangan
  return th === ta ? "home" : "away";
}

export const winnerOf = (s: Shootout): TeamId | null =>
  nextTeam(s)
    ? null
    : goalsOf(s, "home") > goalsOf(s, "away")
      ? "home"
      : "away";

export const kickerOf = (s: Shootout, team: TeamId) =>
  s.order[team][takenBy(s, team) % s.order[team].length];
