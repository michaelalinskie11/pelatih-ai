// Pemain terbaik laga, dihitung dari kejadian yang benar-benar tercatat.

import type { MatchEvent } from "@/sim/types";

export interface Standout {
  /** ID simulasi, misalnya "home-9". */
  player: string;
  goals: number;
  saves: number;
  steals: number;
}

const WORTH = { goals: 5, saves: 1.6, steals: 0.8 };
const score = (s: Standout) => s.goals * WORTH.goals + s.saves * WORTH.saves + s.steals * WORTH.steals;

/** Nilai tertinggi menang; jika sama, pemain tim pemenang yang dipilih. null jika tidak ada kejadian berarti. */
export function bestPlayer(events: MatchEvent[], winner: "home" | "away" | null): Standout | null {
  const all = new Map<string, Standout>();
  const of = (id: string) => {
    let s = all.get(id);
    if (!s) all.set(id, (s = { player: id, goals: 0, saves: 0, steals: 0 }));
    return s;
  };
  for (const e of events) {
    if (!e.player) continue;
    if (e.type === "goal" && e.other !== "own-goal") of(e.player).goals++;
    else if (e.type === "save") of(e.player).saves++;
    else if (e.type === "steal") of(e.player).steals++;
  }
  const bonus = (s: Standout) => (winner && s.player.startsWith(winner) ? 0.5 : 0);
  return [...all.values()].sort((a, b) => score(b) + bonus(b) - score(a) - bonus(a))[0] ?? null;
}

/** "2 gol dan 3 rebutan" */
export function describeStandout(s: Standout): string {
  const parts = [s.goals && `${s.goals} gol`, s.saves && `${s.saves} penyelamatan`, s.steals && `${s.steals} rebutan`].filter(Boolean) as string[];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} dan ${parts.at(-1)}` : parts[0];
}
