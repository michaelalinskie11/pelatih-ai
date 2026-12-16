// Panggung adu penalti: posisi pemain, lintasan bola, lompatan kiper, dan kamera, sebagai fungsi
// waktu. Hasil tiap tendangan dihitung src/game/penalty.ts tepat saat bola ditendang.

import {
  aiAim,
  guess,
  type Kick,
  kickerOf,
  nextTeam,
  type Outcome,
  resolve,
  type Shootout,
  strike,
  winnerOf,
  type Zone,
  ZONE_U,
  zoneOf,
} from "@/game/penalty";
import { GOAL_HALF, HALF_LENGTH } from "@/sim/constants";
import type { MatchState, TeamId, Vec } from "@/sim/types";

export type Phase = "bidik" | "lari" | "terbang" | "hasil" | "selesai";

const RUN = 0.8;
const FLIGHT = 0.42;
const SHOW = 2.4;
/** Penendang AI menunggu sebentar supaya pemain sempat memilih arah lompat. */
const AI_WAIT = 2.2;
const GOAL_H = 2.05;
const SPOT = 6;

/** Pesan adu penalti derby online (dikirim lewat sambungan yang sama dengan perintah pelatih). */
export type PenaltyMsg =
  | { ev: "mulai" }
  | { ev: "tendang"; n: number; aim: { u: number; v: number }; power: number }
  | { ev: "lompat"; n: number; zone: Zone }
  | { ev: "hasil"; n: number; kick: Kick };

/**
 * solo: melawan AI (penendang dan kiper AI untuk tim lawan).
 * host: derby, tuan rumah menghitung hasil setiap tendangan dan mengirimkannya.
 * guest: derby, tamu mengirim bidikan dan lompatannya, lalu memakai hasil dari tuan rumah.
 */
export type StageRole = "solo" | "host" | "guest";

export interface StagePose {
  pos: Vec;
  facing: number;
  speed: number;
}

/** Ringkasan untuk panel kontrol (diperbarui lewat HUD). */
export interface PenaltyView {
  phase: Phase;
  team: TeamId | null;
  kicker: string | null;
  /** Pemain manusia sedang menendang (tuan rumah) atau menjaga gawang (tamu menendang). */
  you: "tendang" | "jaga" | null;
  kicks: { team: TeamId; outcome: Outcome }[];
  last: Kick | null;
  /** Kiper lawan sudah membaca kebiasaanmu. */
  read: { zone: Zone; share: number } | null;
  winner: TeamId | null;
  /** Detik tersisa untuk memilih arah lompat. */
  countdown: number;
}

export class PenaltyStage {
  shootout: Shootout;
  phase: Phase = "bidik";
  t = 0;
  private plan: { aim: { u: number; v: number }; power: number } | null = null;
  private dive: Zone | null = null;
  private kick: Kick | null = null;
  /** Arah tendangan pemain manusia, untuk dibaca kiper AI. */
  private habits: Zone[] = [];
  private lastRead: PenaltyView["read"] = null;
  /** Tamu derby: hasil tendangan dari tuan rumah, dipakai saat bola ditendang. */
  private result: Kick | null = null;

  constructor(
    private state: MatchState,
    private rng: () => number = Math.random,
    /** Tim pemain di layar ini. */
    private me: TeamId = "home",
    private role: StageRole = "solo",
    private send: (m: PenaltyMsg) => void = () => {},
  ) {
    const order = (team: TeamId) => {
      const ps = state.players.filter((p) => p.team === team);
      const keeper = ps.find((p) => p.role === "GK")!;
      return {
        kickers: [
          ...ps
            .filter((p) => p !== keeper)
            .sort((a, b) => b.attrs.shooting - a.attrs.shooting),
          keeper,
        ].map((p) => p.id),
        keeper: keeper.id,
      };
    };
    const [h, a] = [order("home"), order("away")];
    this.shootout = {
      kicks: [],
      order: { home: h.kickers, away: a.kickers },
      keepers: { home: h.keeper, away: a.keeper },
    };
  }

  get team(): TeamId | null {
    return this.phase === "selesai"
      ? null
      : (this.kick?.team ?? nextTeam(this.shootout));
  }
  private dirOf = (team: TeamId) => (team === "home" ? 1 : -1);
  private player = (id: string) => this.state.players.find((p) => p.id === id)!;

  /** Pemain manusia menendang: titik bidik di gawang dan tenaga 0..1. */
  shoot(aim: { u: number; v: number }, power: number) {
    if (this.phase !== "bidik" || this.team !== this.me) return;
    if (this.role === "solo") this.habits.push(zoneOf(aim.u));
    if (this.role !== "solo") this.send({ ev: "tendang", n: this.shootout.kicks.length, aim, power });
    this.run(aim, power);
  }

  private run(aim: { u: number; v: number }, power: number) {
    this.plan = { aim, power };
    this.phase = "lari";
    this.t = 0;
  }

  /** Pemain manusia menjaga gawang: arah lompat dari sudut pandang penendang. */
  chooseDive(zone: Zone) {
    if (
      this.team !== this.me &&
      (this.phase === "bidik" || this.phase === "lari") &&
      !this.dive
    ) {
      this.dive = zone;
      if (this.role === "guest") this.send({ ev: "lompat", n: this.shootout.kicks.length, zone });
    }
  }

  /** Derby: pesan dari perangkat lawan. Pesan untuk tendangan lain (terlambat) diabaikan. */
  receive(m: PenaltyMsg) {
    if (m.ev === "mulai" || m.n !== this.shootout.kicks.length) return;
    if (m.ev === "tendang" && this.phase === "bidik" && this.team !== this.me) this.run(m.aim, m.power);
    else if (m.ev === "lompat" && this.role === "host" && !this.dive) this.dive = m.zone;
    else if (m.ev === "hasil" && this.role === "guest") this.result = m.kick;
  }

  advance(dt: number) {
    if (this.phase === "selesai") return;
    this.t += dt;
    const team = this.team;
    if (!team) return;
    if (this.role === "solo" && this.phase === "bidik" && team !== this.me && this.t > AI_WAIT) {
      const kicker = this.player(kickerOf(this.shootout, "away"));
      this.plan = aiAim(kicker.attrs.shooting, this.rng);
      this.phase = "lari";
      this.t = 0;
    } else if (this.phase === "lari" && this.t >= RUN) {
      if (this.role === "guest") {
        // Tunggu hasil resmi dari tuan rumah (biasanya sudah tiba bersamaan).
        if (!this.result) return;
        this.kick = this.result;
        this.result = null;
        this.shootout.kicks.push(this.kick);
      } else {
        this.strike(team);
        if (this.role === "host") this.send({ ev: "hasil", n: this.shootout.kicks.length - 1, kick: this.kick! });
      }
      this.phase = "terbang";
      this.t = 0;
    } else if (this.phase === "terbang" && this.t >= FLIGHT) {
      this.phase = "hasil";
      this.t = 0;
    } else if (this.phase === "hasil" && this.t >= SHOW) {
      this.kick = null;
      this.plan = null;
      this.dive = null;
      this.t = 0;
      this.phase = nextTeam(this.shootout) ? "bidik" : "selesai";
    }
  }

  private strike(team: TeamId) {
    const s = this.shootout;
    const kicker = this.player(kickerOf(s, team));
    const keeper = this.player(s.keepers[team === "home" ? "away" : "home"]);
    const plan = this.plan!;
    let dive: Zone;
    if (this.role === "solo" && team === this.me) {
      // Kiper AI membaca kebiasaan arah tendangan pemain.
      const g = guess(this.habits.slice(0, -1), this.rng);
      dive = g.dive;
      this.lastRead = g.read ? { zone: g.read, share: g.confidence } : null;
    } else dive = this.dive ?? "tengah";
    const ball = strike(plan.aim, plan.power, kicker.attrs.shooting, this.rng);
    const outcome = resolve(
      ball,
      plan.power,
      dive,
      keeper.attrs.keeping,
      this.rng,
    );
    this.kick = {
      team,
      kicker: kicker.id,
      keeper: keeper.id,
      aim: plan.aim,
      ball,
      power: plan.power,
      dive,
      outcome,
    };
    s.kicks.push(this.kick);
  }

  // ---------------- Tampilan ----------------

  private goalX(team: TeamId) {
    return this.dirOf(team) * HALF_LENGTH;
  }
  /** Titik gawang (u, v) dalam koordinat lapangan, untuk tim yang menendang. */
  private goalPoint(team: TeamId, u: number, v: number) {
    return {
      x: this.goalX(team),
      y: u * GOAL_HALF * this.dirOf(team),
      h: v * GOAL_H,
    };
  }

  pose(i: number): StagePose {
    const p = this.state.players[i];
    const team = this.team ?? "home";
    const dir = this.dirOf(team);
    const spot = { x: this.goalX(team) - dir * SPOT, y: 0 };
    const kicking =
      this.kick?.kicker ??
      (this.phase !== "selesai" ? kickerOf(this.shootout, team) : null);
    if (p.id === kicking) {
      const back = { x: spot.x - dir * 2.4, y: 0.6 };
      if (this.phase === "bidik")
        return { pos: back, facing: dir > 0 ? 0 : Math.PI, speed: 0 };
      if (this.phase === "lari") {
        const k = Math.min(1, this.t / RUN);
        return {
          pos: {
            x: back.x + (spot.x - dir * 0.4 - back.x) * k,
            y: back.y * (1 - k),
          },
          facing: Math.atan2(-back.y, spot.x - back.x),
          speed: 4.5,
        };
      }
      return {
        pos: { x: spot.x - dir * 0.4, y: 0 },
        facing: dir > 0 ? 0 : Math.PI,
        speed: 0,
      };
    }
    if (p.id === this.shootout.keepers[team === "home" ? "away" : "home"]) {
      return {
        pos: { x: this.goalX(team) - dir * 0.45, y: 0 },
        facing: dir > 0 ? Math.PI : 0,
        speed: 0,
      };
    }
    // Pemain lain berbaris di garis tengah, bergandengan seperti adu penalti sungguhan.
    const others = this.state.players.filter(
      (q) =>
        q.id !== kicking &&
        q.id !== this.shootout.keepers.home &&
        q.id !== this.shootout.keepers.away,
    );
    const k = others.indexOf(p);
    return {
      pos: { x: 0, y: -5 + k * 1.25 },
      facing: dir > 0 ? 0 : Math.PI,
      speed: 0,
    };
  }

  kickOf(i: number) {
    const p = this.state.players[i];
    if (this.kick?.kicker === p.id && this.phase !== "bidik")
      return {
        since: this.phase === "lari" ? Infinity : this.elapsedSinceKick(),
        foot: "kanan" as const,
        power: this.kick.power,
      };
    return { since: Infinity, foot: "kanan" as const, power: 0 };
  }
  private elapsedSinceKick() {
    return this.phase === "terbang" ? this.t : FLIGHT + this.t;
  }

  saveOf(i: number) {
    const p = this.state.players[i];
    const k = this.kick;
    if (!k || p.id !== k.keeper) return { since: Infinity, x: 0, y: 0, h: 0 };
    const saved = k.outcome === "ditepis" || k.outcome === "ditangkap";
    // Kiper melompat sesaat sebelum bola sampai; jika menebak benar, tangannya menuju bola.
    const at = saved
      ? this.goalPoint(k.team, k.ball.u, k.ball.v)
      : this.goalPoint(k.team, ZONE_U[k.dive] * 1.15, 0.45);
    return {
      since: this.elapsedSinceKick() + 0.12,
      x: at.x - this.dirOf(k.team) * 0.5,
      y: at.y,
      h: at.h,
    };
  }

  ball(): { pos: Vec; height: number; held: number } {
    const team = this.team ?? "home";
    const dir = this.dirOf(team);
    const spot = { x: this.goalX(team) - dir * SPOT, y: 0 };
    const k = this.kick;
    if (!k || this.phase === "bidik" || this.phase === "lari")
      return { pos: spot, height: 0, held: 0 };
    const end = this.goalPoint(k.team, k.ball.u, Math.min(k.ball.v, 1.4));
    const f = this.phase === "terbang" ? this.t / FLIGHT : 1;
    // Melayang dari titik penalti ke gawang dengan sedikit lengkungan.
    const fly = (s: number) => ({
      x: spot.x + (end.x - spot.x) * s,
      y: end.y * s,
      h: end.h * s + Math.sin(s * Math.PI) * 0.35 * k.power,
    });
    if (this.phase === "terbang") return toBall(fly(f), 0);
    const t = this.t;
    switch (k.outcome) {
      case "gol": {
        // Masuk dan tertahan jaring.
        const s = Math.min(1, t / 0.35);
        return toBall(
          {
            x: end.x + dir * 0.9 * s,
            y: end.y * (1 + 0.1 * s),
            h: Math.max(0.11, end.h * (1 - s * 1.4)),
          },
          0,
        );
      }
      case "ditangkap":
        return toBall(
          { x: end.x - dir * 0.6, y: end.y * 0.4, h: 1 },
          Math.min(1, t / 0.3),
        );
      case "ditepis": {
        const s = Math.min(1, t / 0.8);
        const side = Math.sign(end.y) || 1;
        return toBall(
          {
            x: end.x + dir * 1.2 * s,
            y: end.y + side * 2.5 * s,
            h: Math.max(0.11, end.h + Math.sin(s * Math.PI) * 1.4),
          },
          0,
        );
      }
      case "tiang": {
        const s = Math.min(1, t / 0.9);
        return toBall(
          {
            x: end.x - dir * 4 * s,
            y: end.y * (1 - s * 0.5),
            h: Math.max(0.11, end.h * (1 - s) + Math.sin(s * Math.PI) * 0.6),
          },
          0,
        );
      }
      default: {
        const s = Math.min(1, t / 0.6);
        return toBall(
          {
            x: end.x + dir * 4 * s,
            y: end.y * (1 + 0.6 * s),
            h: end.h + s * 0.8,
          },
          0,
        );
      }
    }
  }

  /** Kamera: di belakang penendang saat kamu menendang, di belakang gawang saat kamu menjaga. */
  camera(): { pos: [number, number, number]; look: [number, number, number] } {
    const team = this.team ?? this.shootout.kicks.at(-1)?.team ?? "home";
    const dir = this.dirOf(team);
    const goal = this.goalX(team);
    const spot = goal - dir * SPOT;
    // Giliran kita menendang: dari belakang penendang; giliran lawan: dari belakang gawang kita.
    if (team === this.me)
      return { pos: [spot - dir * 6.2, 2.1, 1.3], look: [goal, 0.95, 0] };
    return { pos: [goal + dir * 3.4, 1.95, 0.6], look: [spot, 0.8, 0] };
  }

  celebrating(id: string) {
    return (
      this.phase === "hasil" &&
      this.kick?.kicker === id &&
      this.kick.outcome === "gol"
    );
  }

  view(): PenaltyView {
    const team = this.team;
    return {
      phase: this.phase,
      team,
      kicker: team
        ? (this.kick?.kicker ?? kickerOf(this.shootout, team))
        : null,
      you: team === null ? null : team === this.me ? "tendang" : "jaga",
      kicks: this.shootout.kicks.map((k) => ({
        team: k.team,
        outcome: k.outcome,
      })),
      last:
        this.phase === "hasil" || this.phase === "selesai"
          ? (this.shootout.kicks.at(-1) ?? null)
          : null,
      read: this.lastRead,
      winner: this.phase === "selesai" ? winnerOf(this.shootout) : null,
      countdown:
        this.role === "solo" && team !== this.me && this.phase === "bidik"
          ? Math.max(0, AI_WAIT - this.t) + RUN
          : 0,
    };
  }
}

/** Ball3D menggambar tinggi bola sebagai h² x 1,6; balik rumus itu agar tingginya tepat. */
function toBall(p: { x: number; y: number; h: number }, held: number) {
  return {
    pos: { x: p.x, y: p.y },
    height: Math.sqrt(Math.max(0, p.h - 0.11) / 1.6),
    held,
  };
}
