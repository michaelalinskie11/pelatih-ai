// Pengaturan satu pertandingan (hasil dari menu sebelum kickoff).

import { OPPONENT_STYLES } from "@/coach/tactics";
import { type Bonus, defaultLineup, type Kit, TEAMS, teamById } from "./teams";

export interface StadiumPreset {
  id: string;
  name: string;
  tagline: string;
  /** Warna langit/latar & kabut. */
  sky: string;
  /** Matahari / lampu utama. */
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  grass: [string, string];
  standColor: [string, string];
  /** 0..1: seberapa penuh tribun. */
  crowd: number;
  floodlights: boolean;
  /** Atap di atas seluruh lapangan (arena tertutup). */
  indoor: boolean;
}

export const STADIUMS: StadiumPreset[] = [
  {
    id: "gelora-malam",
    name: "Gelora Malam",
    tagline: "Lampu sorot, tribun penuh",
    sky: "#0b1222",
    sunColor: "#fff6e0",
    sunIntensity: 2.6,
    sunPosition: [12, 32, 18],
    hemiSky: "#bcd3ff",
    hemiGround: "#1b2a1e",
    hemiIntensity: 0.9,
    grass: ["#3f9b4a", "#47a853"],
    standColor: ["#4a4f63", "#565c73"],
    crowd: 1,
    floodlights: true,
    indoor: false,
  },
  {
    id: "lapangan-kampung",
    name: "Lapangan Kampung",
    tagline: "Sore hari, penonton seadanya",
    sky: "#f0a35e",
    sunColor: "#ffd2a1",
    sunIntensity: 2.2,
    sunPosition: [-30, 14, 10],
    hemiSky: "#ffd9b0",
    hemiGround: "#4a5a2e",
    hemiIntensity: 1.1,
    grass: ["#5d9a3a", "#679f43"],
    standColor: ["#8a6a4a", "#9a7a58"],
    crowd: 0.35,
    floodlights: false,
    indoor: false,
  },
  {
    id: "gor-tertutup",
    name: "GOR Tertutup",
    tagline: "Arena indoor, lampu putih",
    sky: "#15171c",
    sunColor: "#f4f8ff",
    sunIntensity: 2.4,
    sunPosition: [2, 30, 4],
    hemiSky: "#e8eef8",
    hemiGround: "#2a2d33",
    hemiIntensity: 1.2,
    grass: ["#2f8f57", "#36985f"],
    standColor: ["#3a3f4a", "#444a57"],
    crowd: 0.75,
    floodlights: false,
    indoor: true,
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
