// "Liga Jajanan": tim & pemain fiktif. Nama dibuat lucu, tapi atributnya
// benar-benar dipakai simulasi (kecepatan, tembakan, umpan, stamina, kiper).

import type { Foot, PlayerInput, Role } from "@/sim/types";

export type { Foot };

export interface PlayerProfile {
  id: string;
  name: string;
  number: number;
  position: Role;
  foot: Foot;
  /** Atribut 40..99. */
  pace: number;
  shooting: number;
  passing: number;
  stamina: number;
  keeping: number;
}

export interface Kit {
  shirt: string;
  shorts: string;
  socks: string;
}

export interface TeamProfile {
  id: string;
  name: string;
  short: string;
  motto: string;
  /** Pilihan jersey kandang & tandang. */
  kits: [Kit, Kit];
  /** Warna aksen untuk antarmuka. */
  accent: string;
  squad: PlayerProfile[];
}

type Row = [name: string, number: number, position: Role, foot: Foot, pace: number, shooting: number, passing: number, stamina: number, keeping: number];

function squad(teamId: string, rows: Row[]): PlayerProfile[] {
  return rows.map(([name, number, position, foot, pace, shooting, passing, stamina, keeping]) => ({
    id: `${teamId}-${number}`,
    name,
    number,
    position,
    foot,
    pace,
    shooting,
    passing,
    stamina,
    keeping,
  }));
}

export const TEAMS: TeamProfile[] = [
  {
    id: "bakso",
    name: "Bakso München",
    short: "BAK",
    motto: "Menggelinding sampai gawang",
    accent: "#e8742a",
    kits: [
      { shirt: "#e8742a", shorts: "#4a2c1a", socks: "#e8742a" },
      { shirt: "#f4ead8", shorts: "#e8742a", socks: "#f4ead8" },
    ],
    squad: squad("bakso", [
      ["Manuel Neurat", 1, "GK", "kanan", 52, 30, 55, 70, 82],
      ["Joshua Kimie", 2, "DEF", "kanan", 66, 45, 62, 80, 20],
      ["Alphonso Tetelan", 4, "DEF", "kiri", 70, 40, 58, 76, 20],
      ["Jamal Miesiala", 8, "MID", "kanan", 72, 64, 82, 78, 20],
      ["Harry Kuah", 9, "FWD", "kanan", 76, 86, 60, 70, 20],
      ["Leroy Sawi", 7, "FWD", "kiri", 88, 74, 64, 66, 20],
      ["Thomas Mieller", 6, "MID", "kanan", 64, 58, 76, 88, 20],
      ["Oliver Kecap", 12, "GK", "kanan", 48, 25, 50, 70, 74],
    ]),
  },
  {
    id: "rendang",
    name: "Rendang Madrid",
    short: "REN",
    motto: "Dimasak lama, menang selamanya",
    accent: "#a3242b",
    kits: [
      { shirt: "#a3242b", shorts: "#1f1f1f", socks: "#d9a521" },
      { shirt: "#d9a521", shorts: "#a3242b", socks: "#a3242b" },
    ],
    squad: squad("rendang", [
      ["Thibaut Kunyit", 1, "GK", "kanan", 50, 28, 60, 72, 86],
      ["Antonio Rendiger", 3, "DEF", "kanan", 62, 42, 64, 86, 20],
      ["Ferland Mendang", 5, "DEF", "kanan", 68, 48, 60, 82, 20],
      ["Jude Belinjoham", 10, "MID", "kiri", 70, 70, 88, 80, 20],
      ["Kylian Mbapedas", 9, "FWD", "kanan", 74, 84, 62, 74, 20],
      ["Vini Cabe Jr.", 11, "FWD", "kanan", 84, 76, 58, 68, 20],
      ["Luka Modrempah", 8, "MID", "kanan", 66, 60, 78, 84, 20],
      ["Iker Casilado", 21, "GK", "kiri", 46, 22, 52, 68, 76],
    ]),
  },
  {
    id: "esteh",
    name: "Es Teh Manis United",
    short: "ETM",
    motto: "Dingin di lapangan, segar di klasemen",
    accent: "#3e8e5a",
    kits: [
      { shirt: "#3e8e5a", shorts: "#f1e6c8", socks: "#3e8e5a" },
      { shirt: "#f1e6c8", shorts: "#3e8e5a", socks: "#f1e6c8" },
    ],
    squad: squad("esteh", [
      ["David de Gelas", 1, "GK", "kanan", 54, 30, 64, 74, 80],
      ["Rio Ferdingin", 4, "DEF", "kanan", 60, 38, 66, 84, 20],
      ["Lisandro Manistinez", 2, "DEF", "kiri", 72, 44, 70, 78, 20],
      ["Bruno Fernanteh", 6, "MID", "kanan", 68, 62, 90, 82, 20],
      ["Paul Poci", 10, "MID", "kiri", 74, 72, 86, 76, 20],
      ["Marcus Rasaford", 9, "FWD", "kanan", 80, 80, 68, 72, 20],
      ["Kristiano Ronaldingin", 7, "FWD", "kanan", 86, 70, 66, 70, 20],
      ["Edwin van der Sirup", 13, "GK", "kanan", 50, 24, 56, 70, 72],
    ]),
  },
  {
    id: "kerupuk",
    name: "Borussia Kerupuk",
    short: "KRK",
    motto: "Renyah di depan, keras di belakang",
    accent: "#e9c03b",
    kits: [
      { shirt: "#e9c03b", shorts: "#ffffff", socks: "#e9c03b" },
      { shirt: "#ffffff", shorts: "#c9302c", socks: "#e9c03b" },
    ],
    squad: squad("kerupuk", [
      ["Gregor Toples", 1, "GK", "kanan", 52, 28, 58, 72, 84],
      ["Mats Kriukmels", 3, "DEF", "kanan", 64, 46, 56, 88, 20],
      ["Nico Udangterbeck", 5, "DEF", "kanan", 70, 50, 60, 80, 20],
      ["Marco Renyus", 8, "MID", "kanan", 72, 66, 80, 78, 20],
      ["Erling Garingland", 9, "FWD", "kanan", 78, 88, 58, 68, 20],
      ["Jadon Sangrai", 11, "FWD", "kiri", 90, 72, 60, 64, 20],
      ["Mario Goreng", 7, "MID", "kiri", 76, 64, 74, 76, 20],
      ["Marwin Melempem", 23, "GK", "kanan", 44, 20, 48, 60, 68],
    ]),
  },
  {
    id: "cilok",
    name: "Inter Cilok",
    short: "CIL",
    motto: "Kenyal, bulat, tak terkalahkan",
    accent: "#7b4fc9",
    kits: [
      { shirt: "#7b4fc9", shorts: "#2a1b4a", socks: "#f06aa8" },
      { shirt: "#f06aa8", shorts: "#7b4fc9", socks: "#7b4fc9" },
    ],
    squad: squad("cilok", [
      ["Yann Somay", 1, "GK", "kanan", 56, 30, 62, 74, 78],
      ["Javier Zanaci", 2, "DEF", "kanan", 74, 44, 62, 78, 20],
      ["Stefan de Kenyal", 4, "DEF", "kiri", 62, 40, 58, 86, 20],
      ["Hakan Cilokhanoglu", 10, "MID", "kanan", 76, 74, 84, 74, 20],
      ["Lautaro Saustinez", 9, "FWD", "kanan", 80, 82, 64, 70, 20],
      ["Romelu Lukacang", 7, "FWD", "kiri", 88, 76, 62, 66, 20],
      ["Nicolo Cirella", 6, "MID", "kanan", 68, 58, 80, 86, 20],
      ["Samir Tusukgigovic", 22, "GK", "kanan", 48, 24, 52, 68, 72],
    ]),
  },
  {
    id: "sambal",
    name: "Sporting Sambal Ijo",
    short: "SIJ",
    motto: "Pedasnya sampai menit terakhir",
    accent: "#2f7d3b",
    kits: [
      { shirt: "#2f7d3b", shorts: "#151515", socks: "#2f7d3b" },
      { shirt: "#151515", shorts: "#2f7d3b", socks: "#c8e24a" },
    ],
    squad: squad("sambal", [
      ["Gigi Buffedas", 1, "GK", "kanan", 54, 30, 56, 76, 83],
      ["Giorgio Cabellini", 3, "DEF", "kanan", 66, 46, 60, 88, 20],
      ["Leonardo Tomatucci", 5, "DEF", "kiri", 72, 44, 62, 80, 20],
      ["Andrea Pirlombok", 8, "MID", "kanan", 70, 66, 84, 82, 20],
      ["Lionel Messijo", 9, "FWD", "kanan", 82, 86, 60, 72, 20],
      ["Mohamed Sambalah", 11, "FWD", "kanan", 86, 74, 64, 68, 20],
      ["Kevin De Cobekne", 6, "MID", "kiri", 66, 60, 78, 90, 20],
      ["Alisson Bawangker", 30, "GK", "kanan", 46, 22, 50, 70, 70],
    ]),
  },
];

export const teamById = (id: string) => TEAMS.find((t) => t.id === id) ?? TEAMS[0];

/** Tambahan atribut dari latihan di Mode Liga. */
export type Bonus = Partial<Record<"pace" | "shooting" | "passing" | "stamina" | "keeping", number>>;
const MAX_ATTR = 97;

/** Tim dengan atribut yang sudah ditambah hasil latihan. Kemampuan kiper hanya naik untuk kiper. */
export function withBonus(team: TeamProfile, bonus: Bonus | undefined): TeamProfile {
  if (!bonus || Object.keys(bonus).length === 0) return team;
  const up = (value: number, plus = 0) => Math.min(MAX_ATTR, value + plus);
  return {
    ...team,
    squad: team.squad.map((p) => ({
      ...p,
      pace: up(p.pace, bonus.pace),
      shooting: up(p.shooting, bonus.shooting),
      passing: up(p.passing, bonus.passing),
      stamina: up(p.stamina, bonus.stamina),
      keeping: p.position === "GK" ? up(p.keeping, bonus.keeping) : p.keeping,
    })),
  };
}

/** Susunan awal bawaan: 1 kiper + 4 pemain lapangan dengan atribut terbaik per posisi. */
export function defaultLineup(team: TeamProfile): { starters: string[]; bench: string[] } {
  const byRating = (p: PlayerProfile) => (p.position === "GK" ? p.keeping : p.pace + p.shooting + p.passing + p.stamina);
  const sorted = [...team.squad].sort((a, b) => byRating(b) - byRating(a));
  const gk = sorted.find((p) => p.position === "GK")!;
  const outfield = sorted.filter((p) => p.position !== "GK");
  // Utamakan 2 bek, 1 gelandang, 1 penyerang.
  const pick = (pos: Role, n: number) => outfield.filter((p) => p.position === pos).slice(0, n);
  const chosen = [...pick("DEF", 2), ...pick("MID", 1), ...pick("FWD", 1)];
  const starters = [gk.id, ...chosen.map((p) => p.id)];
  return { starters, bench: team.squad.filter((p) => !starters.includes(p.id)).map((p) => p.id) };
}

/** Ubah profil pemain menjadi data yang dipakai simulasi. */
export function toPlayerInput(p: PlayerProfile): PlayerInput {
  return {
    id: p.id,
    name: p.name,
    number: p.number,
    foot: p.foot,
    attrs: { pace: p.pace, shooting: p.shooting, passing: p.passing, stamina: p.stamina, keeping: p.keeping },
  };
}

/**
 * Susun 5 pemain inti sesuai slot formasi (kiper, bek, bek, gelandang, penyerang).
 * Pemain ditempatkan di slot yang paling cocok dengan posisinya.
 */
export function orderForFormation(players: PlayerProfile[]): PlayerProfile[] {
  const slots: Role[] = ["GK", "DEF", "DEF", "MID", "FWD"];
  const left = [...players];
  const take = (role: Role) => {
    const i = left.findIndex((p) => p.position === role);
    return i >= 0 ? left.splice(i, 1)[0] : undefined;
  };
  const placed = slots.map((role) => take(role));
  // Slot yang belum terisi diisi pemain sisa (misalnya 3 penyerang dan 0 gelandang).
  return placed.map((p) => p ?? left.shift()!).filter(Boolean);
}

/** Nilai rata-rata satu pemain (untuk ditampilkan di menu). */
export function overall(p: PlayerProfile): number {
  if (p.position === "GK") return Math.round(p.keeping * 0.7 + p.passing * 0.15 + p.stamina * 0.15);
  const w = { DEF: [0.25, 0.1, 0.3, 0.35], MID: [0.2, 0.2, 0.4, 0.2], FWD: [0.3, 0.45, 0.15, 0.1] }[p.position];
  return Math.round(p.pace * w[0] + p.shooting * w[1] + p.passing * w[2] + p.stamina * w[3]);
}
