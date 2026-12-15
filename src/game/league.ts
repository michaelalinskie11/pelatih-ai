// Mode Liga Jajanan: jadwal, hasil, klasemen, top skor. Murni kode tanpa tampilan,
// jadi bisa diuji langsung: npx tsx scripts/test-league.ts

import { OPPONENT_STYLES } from "@/coach/tactics";
import { simulateFull } from "@/sim/match";
import type { TeamId } from "@/sim/types";
import { kitsClash, type MatchSetup, STADIUMS } from "./setup";
import { type Bonus, defaultLineup, orderForFormation, TEAMS, teamById, toPlayerInput, withBonus } from "./teams";

export interface Fixture {
  home: string;
  away: string;
}

export interface Result extends Fixture {
  round: number;
  hg: number;
  ag: number;
  /** ID profil pencetak gol, satu entri per gol (gol bunuh diri tidak dicatat). */
  scorers: string[];
}

export interface News {
  headline: string;
  body: string;
  source: "ai" | "kode";
}

export type FocusId = "fisik" | "tembakan" | "umpan" | "kiper";

/** Menu latihan mingguan. Hasilnya menetap sampai akhir musim. */
export const FOCUS: { id: FocusId; name: string; effect: string; bonus: Bonus }[] = [
  { id: "fisik", name: "Fisik", effect: "Kecepatan +1, stamina +2", bonus: { pace: 1, stamina: 2 } },
  { id: "tembakan", name: "Tembakan", effect: "Tembakan +3", bonus: { shooting: 3 } },
  { id: "umpan", name: "Umpan", effect: "Umpan +3", bonus: { passing: 3 } },
  { id: "kiper", name: "Kiper", effect: "Penyelamatan +3", bonus: { keeping: 3 } },
];

export interface League {
  version: 1;
  teamId: string;
  minutes: number;
  seed: number;
  fixtures: Fixture[][];
  /** Pekan berikutnya yang harus dimainkan (mulai 0). Sama dengan fixtures.length jika musim selesai. */
  round: number;
  results: Result[];
  lineup: { starters: string[]; bench: string[] };
  /** Fokus latihan pilihan pelatih sebelum tiap pekan (kosong = belum memilih). */
  focus: Record<number, FocusId>;
  /** Koran per pekan. */
  news: Record<number, News>;
  /** Kutipan pelatih dari konferensi pers per pekan (simpanan lama tidak punya). */
  press?: Record<number, { headline: string; quote: string }>;
}

/** Karakter tetap tiap tim sepanjang musim: gaya main & stadion kandang. */
const PROFILE: Record<string, { style: string; stadium: string }> = {
  bakso: { style: "gegenpress", stadium: "gelora-malam" },
  rendang: { style: "serangan-balik", stadium: "gelora-malam" },
  esteh: { style: "tiki-taka", stadium: "gor-tertutup" },
  kerupuk: { style: "gegenpress", stadium: "lapangan-kampung" },
  cilok: { style: "tiki-taka", stadium: "lapangan-kampung" },
  sambal: { style: "parkir-bus", stadium: "gor-tertutup" },
};
export const styleOf = (teamId: string) => OPPONENT_STYLES.find((s) => s.id === PROFILE[teamId]?.style) ?? OPPONENT_STYLES[0];
export const homeStadium = (teamId: string) => PROFILE[teamId]?.stadium ?? STADIUMS[0].id;

/** Jadwal setengah kompetisi (metode lingkaran): setiap pasangan bertemu tepat sekali. */
export function roundRobin(ids: string[]): Fixture[][] {
  const n = ids.length;
  const ring = [...ids];
  const rounds: Fixture[][] = [];
  for (let r = 0; r < n - 1; r++) {
    const matches: Fixture[] = [];
    for (let i = 0; i < n / 2; i++) {
      const [a, b] = [ring[i], ring[n - 1 - i]];
      // Selang-seling kandang/tandang agar adil.
      matches.push((i === 0 ? r : i) % 2 === 0 ? { home: a, away: b } : { home: b, away: a });
    }
    rounds.push(matches);
    ring.splice(1, 0, ring.pop()!);
  }
  return rounds;
}

/** Acak urutan dengan benih tetap. */
function shuffle<T>(list: T[], seed: number): T[] {
  const out = [...list];
  let x = seed >>> 0 || 1;
  for (let i = out.length - 1; i > 0; i--) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((x / 2 ** 32) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function createLeague(teamId: string, opts: { minutes: number; double: boolean; seed: number }): League {
  const single = roundRobin(shuffle(TEAMS.map((t) => t.id), opts.seed));
  const fixtures = opts.double ? [...single, ...single.map((r) => r.map((f) => ({ home: f.away, away: f.home })))] : single;
  return { version: 1, teamId, minutes: opts.minutes, seed: opts.seed, fixtures, round: 0, results: [], lineup: defaultLineup(teamById(teamId)), focus: {}, news: {} };
}

export const isFinished = (l: League) => l.round >= l.fixtures.length;
export const userFixture = (l: League, round = l.round): Fixture | undefined => l.fixtures[round]?.find((f) => f.home === l.teamId || f.away === l.teamId);

/** Benih simulasi untuk satu laga: sama setiap kali, jadi laga yang diulang tidak bisa "dikocok". */
export const matchSeed = (l: League, round: number, index: number) => (Math.imul(l.seed + 1, 2654435761) + round * 7919 + index * 104729) >>> 0;

/** Tim lawan juga berlatih tiap pekan; fokusnya acak tetapi tetap untuk benih yang sama. */
function focusOf(l: League, teamId: string, round: number): FocusId | undefined {
  if (teamId === l.teamId) return l.focus[round];
  const team = TEAMS.findIndex((t) => t.id === teamId);
  return FOCUS[(Math.imul(l.seed + team * 101 + 7, 2654435761 + round * 48271) >>> 8) % FOCUS.length].id;
}

/** Jumlah hasil latihan satu tim sampai pekan ini. */
export function bonusOf(l: League, teamId: string, round = l.round): Bonus {
  const total: Bonus = {};
  for (let r = 0; r <= round; r++) {
    const gain = FOCUS.find((f) => f.id === focusOf(l, teamId, r))?.bonus ?? {};
    for (const [k, v] of Object.entries(gain) as [keyof Bonus, number][]) total[k] = (total[k] ?? 0) + v;
  }
  return total;
}

/** Pilih jersey: tuan rumah memakai jersey kandang, tamu menyesuaikan jika bentrok. */
export function autoKits(homeId: string, awayId: string): { home: 0 | 1; away: 0 | 1 } {
  for (const [home, away] of [[0, 0], [0, 1], [1, 0], [1, 1]] as [0 | 1, 0 | 1][]) {
    if (!kitsClash(teamById(homeId).kits[home], teamById(awayId).kits[away])) return { home, away };
  }
  return { home: 0, away: 1 };
}

/** Pengaturan laga pengguna. Di simulasi, tim pengguna selalu di sisi "home" agar kontrolnya sama. */
export function leagueMatchSetup(l: League): MatchSetup | null {
  const f = userFixture(l);
  if (!f) return null;
  const oppId = f.home === l.teamId ? f.away : f.home;
  const kits = autoKits(f.home, f.away);
  const [mine, theirs] = f.home === l.teamId ? [kits.home, kits.away] : [kits.away, kits.home];
  return {
    home: { teamId: l.teamId, kit: mine, ...l.lineup, bonus: bonusOf(l, l.teamId) },
    away: { teamId: oppId, kit: theirs, styleId: styleOf(oppId).id, ...defaultLineup(teamById(oppId)), bonus: bonusOf(l, oppId) },
    stadiumId: homeStadium(f.home),
    minutes: l.minutes,
  };
}

/** Laga antar tim AI dimainkan sungguhan oleh mesin simulasi, hanya tanpa tampilan. */
function simulateFixture(l: League, f: Fixture, round: number, index: number): Result {
  const inputs = (id: string) => {
    const team = withBonus(teamById(id), bonusOf(l, id, round));
    const { starters } = defaultLineup(team);
    return orderForFormation(starters.map((s) => team.squad.find((p) => p.id === s)!)).map(toPlayerInput);
  };
  const s = simulateFull(matchSeed(l, round, index), {
    duration: l.minutes * 60,
    tactics: { home: styleOf(f.home).tactics, away: styleOf(f.away).tactics },
    lineups: { home: inputs(f.home), away: inputs(f.away) },
  });
  const idOf = (side: TeamId) => (side === "home" ? f.home : f.away);
  const scorers = s.events.filter((e) => e.type === "goal" && e.other !== "own-goal").map((e) => `${idOf(e.team)}-${e.player.split("-")[1]}`);
  return { ...f, round, hg: s.stats.home.goals, ag: s.stats.away.goals, scorers };
}

/** Hasil laga tim lain di pekan berjalan. Berat (bisa >1 detik), jadi di browser dijalankan di worker. */
export function simulateOthers(l: League): Result[] {
  return (l.fixtures[l.round] ?? []).flatMap((f, i) => (f.home === l.teamId || f.away === l.teamId ? [] : [simulateFixture(l, f, l.round, i)]));
}

/** Catat hasil laga pengguna beserta laga lain di pekan yang sama, lalu maju satu pekan. */
export function finishRound(l: League, mine: { us: number; them: number; scorers: string[] }, others: Result[] = simulateOthers(l)): League {
  const f = userFixture(l);
  if (!f) return l;
  const atHome = f.home === l.teamId;
  const own: Result = { ...f, round: l.round, hg: atHome ? mine.us : mine.them, ag: atHome ? mine.them : mine.us, scorers: mine.scorers };
  return { ...l, round: l.round + 1, results: [...l.results, ...others, own] };
}

export interface Row {
  teamId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
  /** Hasil terakhir (lama → baru): M menang, S seri, K kalah. */
  form: ("M" | "S" | "K")[];
}

/** Urutan: poin, selisih gol, gol dicetak, lalu nama. */
export function standings(results: Result[]): Row[] {
  const rows = new Map<string, Row>(TEAMS.map((t) => [t.id, { teamId: t.id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0, form: [] }]));
  const add = (id: string, gf: number, ga: number) => {
    const r = rows.get(id)!;
    r.played++;
    r.gf += gf;
    r.ga += ga;
    if (gf > ga) {
      r.won++;
      r.points += 3;
    } else if (gf === ga) {
      r.drawn++;
      r.points++;
    } else r.lost++;
    r.form.push(gf > ga ? "M" : gf === ga ? "S" : "K");
  };
  for (const r of results) {
    add(r.home, r.hg, r.ag);
    add(r.away, r.ag, r.hg);
  }
  return [...rows.values()].sort(
    (a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || teamById(a.teamId).name.localeCompare(teamById(b.teamId).name),
  );
}

export function topScorers(results: Result[], limit = 5): { playerId: string; teamId: string; name: string; goals: number }[] {
  const count = new Map<string, number>();
  for (const r of results) for (const id of r.scorers) count.set(id, (count.get(id) ?? 0) + 1);
  return [...count]
    .map(([playerId, goals]) => {
      const teamId = playerId.slice(0, playerId.lastIndexOf("-"));
      return { playerId, teamId, goals, name: teamById(teamId).squad.find((p) => p.id === playerId)?.name ?? playerId };
    })
    .sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Penyimpanan di browser. Data rusak atau dari versi lain diabaikan, bukan membuat aplikasi macet.

const KEY = "pelatih-ai:liga";

export function parseLeague(raw: string | null): League | null {
  if (!raw) return null;
  try {
    const l = JSON.parse(raw) as League;
    const known = (id: unknown) => TEAMS.some((t) => t.id === id);
    const ok =
      l.version === 1 &&
      known(l.teamId) &&
      Array.isArray(l.fixtures) &&
      l.fixtures.length > 0 &&
      l.fixtures.flat().every((f) => known(f.home) && known(f.away)) &&
      Number.isInteger(l.round) &&
      Array.isArray(l.results) &&
      l.results.every((r) => known(r.home) && known(r.away) && Array.isArray(r.scorers)) &&
      Array.isArray(l.lineup?.starters) &&
      typeof l.news === "object" &&
      l.news !== null;
    // Simpanan dari versi sebelum ada latihan tetap bisa dilanjutkan.
    return ok ? { ...l, focus: l.focus ?? {} } : null;
  } catch {
    return null;
  }
}

export function loadLeague(): League | null {
  try {
    return parseLeague(window.localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveLeague(l: League | null) {
  try {
    if (l) window.localStorage.setItem(KEY, JSON.stringify(l));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Mode privat / penyimpanan penuh: liga tetap bisa dimainkan, hanya tidak tersimpan.
  }
}
