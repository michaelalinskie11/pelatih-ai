// Penata siaran: memutuskan siapa bicara, kapan, dan tentang apa. Murni logika (tanpa suara),
// jadi bisa diuji tanpa browser. Keluarannya daftar ID rekaman di broadcast.ts.

import type { MatchEvent, TeamId } from "@/sim/types";
import { lineById } from "./broadcast";

/** 0 = selingan, hanya saat sepi; 1 = kejadian, boleh memotong selingan; 2 = gol & peluit akhir, memotong apa pun. */
export type Priority = 0 | 1 | 2;
export interface Cue {
  ids: string[];
  priority: Priority;
}

/** Keadaan laga yang dibutuhkan penata siaran (dibaca beberapa kali per detik). */
export interface Scene {
  t: number;
  duration: number;
  phase: string;
  replay: boolean;
  score: Record<TeamId, number>;
  /** Kejadian sejak pemanggilan terakhir. */
  events: MatchEvent[];
  /** Kiper yang baru saja menepis bola (bukan menangkap). */
  parry: string | null;
  /** Pembawa bola saat ini. */
  owner: string | null;
  possession: Record<TeamId, number>;
  /** Stamina terendah pemain lapangan. */
  lowestStamina: number;
}

export class Director {
  private started = false;
  private ended = false;
  private late = false;
  private tiredAt = -99;
  private lastOwner: string | null = null;
  private wasReplay = false;
  private turn = new Map<string, number>();

  /** `clip` mengubah ID pemain simulasi menjadi awalan rekaman, misalnya "home-9" → "bakso/9". */
  constructor(
    private teams: Record<TeamId, string>,
    private clip: (simId: string) => string | null,
    private random: () => number = Math.random,
  ) {}

  /** Bergiliran, supaya lelucon yang sama tidak terdengar dua kali berturut-turut. */
  private next(group: string, count: number): string {
    const n = this.turn.get(group) ?? Math.floor(this.random() * count);
    this.turn.set(group, n + 1);
    return `${group}${(n % count) + 1}`;
  }
  private chance = (p: number) => this.random() < p;

  /** `quiet` = sudah berapa detik tidak ada yang bicara. */
  update(s: Scene, quiet: number): Cue | null {
    if (!this.started) {
      this.started = true;
      if (s.t < 4) return { ids: ["buka", `${this.teams.home}/tuan`, `${this.teams.away}/tamu`, this.next("a-buka", 2)], priority: 1 };
    }
    const goal = s.events.findLast((e) => e.type === "goal");
    if (goal) return this.goal(goal, s);
    if (s.phase === "fulltime") {
      if (this.ended) return null;
      this.ended = true;
      const { home, away } = s.score;
      if (home === away) return { ids: ["selesai", "seri", "a-tutup"], priority: 2 };
      return { ids: ["selesai", `${this.teams[home > away ? "home" : "away"]}/menang`, "a-tutup"], priority: 2 };
    }
    if (s.replay !== this.wasReplay) {
      this.wasReplay = s.replay;
      if (s.replay) return { ids: [this.next("ulang", 2)], priority: 0 };
    }
    if (s.phase !== "play") return null;

    const at = (e: MatchEvent | undefined) => (e ? this.clip(e.player) : null);
    const sub = at(s.events.findLast((e) => e.type === "sub"));
    if (sub) return { ids: this.chance(0.5) ? [`${sub}-masuk`, "a-ganti"] : [`${sub}-masuk`], priority: 1 };
    const save = at(s.events.findLast((e) => e.type === "save"));
    if (save) return { ids: this.chance(0.3) ? [`${save}-tangkap`, "a-tepis3"] : [`${save}-tangkap`], priority: 1 };
    const parry = s.parry ? this.clip(s.parry) : null;
    if (parry) return { ids: this.chance(0.45) ? [`${parry}-${this.next("tepis", 2)}`, this.next("a-tepis", 2)] : [`${parry}-${this.next("tepis", 2)}`], priority: 1 };
    const shot = at(s.events.findLast((e) => e.type === "shot"));
    if (shot) return { ids: [`${shot}-tembak`], priority: 1 };

    if (!this.late && s.t > s.duration - 22 && s.t > s.duration * 0.6) {
      this.late = true;
      return { ids: ["akhir"], priority: 1 };
    }
    if (quiet > 1.4) {
      const steal = at(s.events.findLast((e) => e.type === "steal"));
      // Kiper yang merebut bola diberi baris tangkapan.
      if (steal && !lineById(`${steal}-rebut`)) return { ids: [`${steal}-tangkap`], priority: 0 };
      if (steal && this.chance(0.7)) return { ids: this.chance(0.15) ? [`${steal}-rebut`, "a-rebut1"] : [`${steal}-rebut`], priority: 0 };
    }
    const owner = s.owner !== this.lastOwner && s.owner ? this.clip(s.owner) : null;
    this.lastOwner = s.owner;
    if (owner && quiet > 2.6 && !s.events.length) {
      // Kiper tidak punya baris "membawa bola".
      if (lineById(`${owner}-bawa`) && this.chance(0.6)) return { ids: [`${owner}-bawa`], priority: 0 };
    }
    if (quiet > 6) return { ids: [this.filler(s)], priority: 0 };
    return null;
  }

  private goal(g: MatchEvent, s: Scene): Cue {
    const { home, away } = s.score;
    const [hi, lo] = [Math.max(home, away), Math.min(home, away)];
    const score = hi > 5 ? [] : [hi === lo ? `sama-${hi}` : `skor-${hi}-${lo}`];
    if (g.other === "own-goal") return { ids: [`${this.teams[g.team]}/bunuh-diri`, ...score], priority: 2 };
    const who = this.clip(g.player);
    return { ids: [...(who ? [`${who}-${this.next("gol", 2)}`] : []), this.next("a-gol", 4), ...score], priority: 2 };
  }

  private filler(s: Scene): string {
    if (s.lowestStamina < 0.5 && s.t - this.tiredAt > 40) {
      this.tiredAt = s.t;
      return "a-capek";
    }
    const total = s.possession.home + s.possession.away;
    const share = total > 10 ? s.possession.home / total : 0.5;
    if (Math.abs(share - 0.5) > 0.08 && this.chance(0.35)) return `${this.teams[share > 0.5 ? "home" : "away"]}/tekan`;
    if (s.t > s.duration * 0.45 && this.chance(0.4)) return s.score.home === s.score.away ? "a-imbang" : "a-unggul";
    return this.next("a-sepi", 4);
  }
}
