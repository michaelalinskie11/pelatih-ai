import { DT } from "@/sim/constants";
import { createMatch, type MatchOptions, step, substitute } from "@/sim/match";
import type { Foot, MatchEvent, MatchState, PlayerInput, Tactics, TeamId, Vec } from "@/sim/types";

/**
 * Jembatan simulasi → tampilan.
 * Simulasi maju dengan langkah tetap (60x per detik) sedangkan layar bisa 60–144 Hz,
 * jadi posisi di antara dua langkah diinterpolasi agar gerakan tetap mulus.
 */
export class SimView {
  state: MatchState;
  private prev: Float32Array;
  private acc = 0;
  private alpha = 1;
  private eventCursor = 0;

  constructor(seed: number, options?: MatchOptions | Partial<Record<TeamId, Tactics>>) {
    this.state = createMatch(seed, options);
    this.prev = new Float32Array(this.state.players.length * 2 + 2);
    this.snapshot();
  }

  private snapshot() {
    const s = this.state;
    s.players.forEach((p, i) => {
      this.prev[i * 2] = p.pos.x;
      this.prev[i * 2 + 1] = p.pos.y;
    });
    const b = s.players.length * 2;
    this.prev[b] = s.ball.pos.x;
    this.prev[b + 1] = s.ball.pos.y;
  }

  /** Majukan simulasi sesuai waktu nyata yang berlalu. Mengembalikan event baru. */
  advance(realDt: number, speed: number): MatchEvent[] {
    this.acc += Math.min(realDt, 0.1) * speed;
    let steps = 0;
    while (this.acc >= DT && steps < 40) {
      this.snapshot();
      step(this.state);
      this.acc -= DT;
      steps++;
    }
    this.alpha = Math.min(1, this.acc / DT);
    const fresh = this.state.events.slice(this.eventCursor);
    this.eventCursor = this.state.events.length;
    for (const e of fresh) {
      if (e.type === "goal") this.lastScorer = e.other === "own-goal" ? null : e.player;
    }
    return fresh;
  }

  private lastScorer: string | null = null;

  private lerpAt(i: number, cur: Vec): Vec {
    const a = this.alpha;
    // Lompatan jauh (misalnya reset kickoff) tidak diinterpolasi.
    const px = this.prev[i];
    const py = this.prev[i + 1];
    if (Math.abs(cur.x - px) > 3 || Math.abs(cur.y - py) > 3) return cur;
    return { x: px + (cur.x - px) * a, y: py + (cur.y - py) * a };
  }

  playerPos(i: number): Vec {
    return this.lerpAt(i * 2, this.state.players[i].pos);
  }
  playerSpeed(i: number): number {
    const v = this.state.players[i].vel;
    return Math.hypot(v.x, v.y);
  }
  playerFacing(i: number): number {
    return this.state.players[i].facing;
  }
  ballPos(): Vec {
    return this.lerpAt(this.state.players.length * 2, this.state.ball.pos);
  }
  ballHeight(): number {
    return this.state.ball.height;
  }
  ballVel(): Vec {
    return this.state.ball.vel;
  }

  /** Info tendangan terakhir pemain ke-i, untuk animasi kaki kiri/kanan. */
  kickOf(i: number): { since: number; foot: Foot; power: number } {
    const k = this.state.players[i].lastKick;
    return k ? { since: this.state.t - k.t, foot: k.foot, power: k.power } : { since: Infinity, foot: "kanan", power: 0 };
  }

  /** Ganti pemain di tengah laga. Posisi interpolasi pemain baru di-reset agar tidak "meluncur". */
  substitute(outId: string, incoming: PlayerInput): boolean {
    const ok = substitute(this.state, outId, incoming);
    if (ok) this.snapshot();
    return ok;
  }

  /** Atur stamina satu pemain (pemain cadangan masuk dengan stamina sisa di bangku). */
  setStamina(playerId: string, stamina: number) {
    const p = this.state.players.find((x) => x.id === playerId);
    if (p) p.stamina = Math.max(0, Math.min(1, stamina));
  }

  /** Ganti taktik satu tim di tengah pertandingan (dipakai Asisten Pelatih). */
  setTactics(team: TeamId, tactics: Tactics) {
    this.state.tactics[team] = { ...tactics };
  }

  /** Rata-rata stamina pemain lapangan satu tim (0..1). */
  averageStamina(team: TeamId): number {
    const outfield = this.state.players.filter((p) => p.team === team && p.role !== "GK");
    return outfield.reduce((sum, p) => sum + p.stamina, 0) / outfield.length;
  }

  /** Pemain yang sedang merayakan gol (selama jeda setelah gol). */
  celebrating(playerId: string): boolean {
    return this.state.phase === "goal" && this.lastScorer === playerId;
  }
}
