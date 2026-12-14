// Pengaturan satu pertandingan (hasil dari menu sebelum kickoff).

import { OPPONENT_STYLES } from "@/coach/tactics";
import { type Bonus, defaultLineup, type Kit, TEAMS, teamById } from "./teams";

export interface StadiumPreset {
  id: string;
  name: string;
  tagline: string;
  /** Warna langit/latar & kabut. */
  sky: string;
  /** Warna cakrawala (langit bergradasi dari `sky` ke sini). */
  horizon: string;
  /** Matahari / lampu utama. */
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  /** Cahaya pantulan dari sekeliling. */
  ambient: number;
  grass: [string, string];
  /** Lampu neon sisi tuan rumah dan tamu. */
  neon: [string, string];
  floor: "rumput" | "kaca";
  /** "arena" = tribun dua tingkat beratap cincin; "kampung" = tribun rendah di lapangan terbuka. */
  shape: "arena" | "kampung";
  /** 0..1: seberapa penuh tribun. */
  crowd: number;
  /** Seberapa terang penonton dibanding lapangan. */
  crowdLight: number;
}

// ID lama dipertahankan agar simpanan liga pemain tetap cocok.
export const STADIUMS: StadiumPreset[] = [
  {
    id: "gelora-malam",
    name: "Neo Gelora",
    tagline: "Arena malam, layar raksasa, tribun penuh",
    sky: "#04060d",
    horizon: "#0c1a33",
    sunColor: "#f3f7ff",
    sunIntensity: 3.4,
    sunPosition: [14, 30, 16],
    ambient: 0.5,
    grass: ["#234a1a", "#416f28"],
    neon: ["#18d6ff", "#ff2e88"],
    floor: "rumput",
    shape: "arena",
    crowd: 1,
    crowdLight: 0.62,
  },
  {
    id: "lapangan-kampung",
    name: "Lapangan Kampung",
    tagline: "Senja, lampu gantung, warga satu RT",
    sky: "#2b3f74",
    horizon: "#ff9a52",
    sunColor: "#ffb36b",
    sunIntensity: 3.6,
    sunPosition: [-26, 11, -9],
    ambient: 0.75,
    grass: ["#3a5a1c", "#6b8a2e"],
    neon: ["#ffc46b", "#ff8a3d"],
    floor: "rumput",
    shape: "kampung",
    crowd: 0.75,
    crowdLight: 0.9,
  },
  {
    id: "gor-tertutup",
    name: "Kubah Kaca 2099",
    tagline: "Lantai LED yang bereaksi pada bola",
    sky: "#03040a",
    horizon: "#150b2e",
    sunColor: "#dfe8ff",
    sunIntensity: 2.2,
    sunPosition: [6, 32, 12],
    ambient: 0.42,
    grass: ["#0b1020", "#131b33"],
    neon: ["#00f0ff", "#a24bff"],
    floor: "kaca",
    shape: "arena",
    crowd: 0.95,
    crowdLight: 0.5,
  },
];

export const stadiumById = (id: string) => STADIUMS.find((s) => s.id === id) ?? STADIUMS[0];

export const DURATIONS = [2, 4, 6] as const;

export interface TeamSetup {
  teamId: string;
  kit: 0 | 1;
  /** Tepat 5 ID pemain (1 kiper + 4 pemain lapangan). */
  starters: string[];
  bench: string[];
  /** Hasil latihan di Mode Liga. */
  bonus?: Bonus;
}

export interface MatchSetup {
  home: TeamSetup;
  away: TeamSetup & { styleId: string };
  stadiumId: string;
  minutes: number;
}

export function defaultSetup(): MatchSetup {
  const home = TEAMS[0];
  const away = TEAMS[1];
  return {
    home: { teamId: home.id, kit: 0, ...defaultLineup(home) },
    away: { teamId: away.id, kit: 0, styleId: OPPONENT_STYLES[0].id, ...defaultLineup(away) },
    stadiumId: STADIUMS[0].id,
    minutes: 2,
  };
}

/** Jarak warna kasar (0..~441) untuk mendeteksi jersey yang bentrok. */
function colorDistance(a: string, b: string): number {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

export const kitsClash = (a: Kit, b: Kit) => colorDistance(a.shirt, b.shirt) < 110;

/**
 * Warna jersey kiper: pilihan yang PALING jauh dari jersey kedua tim.
 * (Versi awal mengambil pilihan pertama jika tidak ada yang cukup jauh, sehingga kiper
 * Kerupuk Kriuk berjersey kuning sama dengan pemain lapangannya.)
 */
export function keeperShirt(own: Kit, other: Kit): string {
  const options = ["#e9c03b", "#2bb3a0", "#ff7a1a", "#9be15d", "#e04ab3", "#1a1a1a", "#f2f2f2", "#3b6fd8"];
  const score = (c: string) => Math.min(colorDistance(c, own.shirt), colorDistance(c, other.shirt));
  return options.reduce((best, c) => (score(c) > score(best) ? c : best), options[0]);
}

export function kitOf(setup: TeamSetup): Kit {
  return teamById(setup.teamId).kits[setup.kit];
}

/** Validasi susunan pemain: tepat 5 pemain inti dengan tepat 1 kiper. */
export function lineupProblem(setup: TeamSetup): string | null {
  const team = teamById(setup.teamId);
  const starters = setup.starters.map((id) => team.squad.find((p) => p.id === id)).filter(Boolean);
  if (starters.length !== 5) return `Pilih tepat 5 pemain inti (sekarang ${starters.length}).`;
  const keepers = starters.filter((p) => p!.position === "GK").length;
  if (keepers !== 1) return keepers === 0 ? "Pemain inti harus punya 1 kiper." : "Hanya boleh 1 kiper di pemain inti.";
  return null;
}
