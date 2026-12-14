import { DT, HALF_LENGTH, HALF_WIDTH } from "@/sim/constants";
import { createMatch, type MatchOptions, step, substitute } from "@/sim/match";
import type { Foot, MatchEvent, MatchState, PlayerInput, Tactics, TeamId, Vec } from "@/sim/types";
import { AFTER_GOAL, ReplayRecorder, type ReplayShot } from "./replay";

/** "wipe" = transisi sesaat sebelum tayangan ulang dimulai. */
export type ReplayState = "off" | "wipe" | "on";
const WIPE_LEAD = 0.35;
/** Setelah gol, pemain melambat dengan konstanta waktu ini (detik), tidak langsung membeku. */
const COAST = 0.35;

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
  private recorder = new ReplayRecorder();
  private playing = false;
  private skipped = false;
  /** Jam tampilan: tetap berjalan selama jeda gol (jam laga berhenti). */
  private clock = 0;
  private goalElapsed = 0;
  /** Laju animasi tubuh pemain: 0 saat jeda, lambat saat tayangan ulang. */
  timeScale = 1;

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
    const dt = Math.min(realDt, 0.1);
    this.timeScale = speed > 0 ? 1 : 0;
    if (this.playing) {
      // Tayangan ulang: simulasi diam, hanya rekaman yang berjalan.
      if (speed > 0) {
        this.timeScale = this.recorder.rate;
        if (!this.recorder.advance(dt)) this.endReplay();
      }
      return [];
    }
    this.acc += dt * speed;
    let steps = 0;
    while (this.acc >= DT && steps < 40) {
      // Tepat sebelum sepak mula ulang, putar rekaman gol terlebih dahulu.
      if (this.state.phase === "goal" && this.state.phaseTimer <= DT && this.recorder.hasFrames && !this.skipped) {
        this.recorder.start();
        this.playing = true;
        this.acc = 0;
        return this.takeEvents();
      }
      this.stepOnce();
      this.acc -= DT;
      steps++;
    }
    this.alpha = Math.min(1, this.acc / DT);
    return this.takeEvents();
  }

  private stepOnce() {
    const before = this.state.phase;
    this.snapshot();
    step(this.state);
    this.clock += DT;
    const now = this.state.phase;
    if (now === "goal") {
      if (before !== "goal") {
        this.goalElapsed = 0;
        this.recorder.markGoal(this.clock, this.state.ball.pos.x);
      } else this.goalElapsed += DT;
    } else if (before === "goal") {
      this.goalElapsed = 0;
      this.skipped = false;
      this.recorder.clear();
    }
    if (now === "play" || (now === "goal" && this.goalElapsed <= AFTER_GOAL)) {
      this.alpha = 1; // rekam posisi tepat di akhir langkah
      this.recorder.record(this.clock, this);
    }
  }

  private takeEvents(): MatchEvent[] {
    const fresh = this.state.events.slice(this.eventCursor);
    this.eventCursor = this.state.events.length;
    for (const e of fresh) {
      if (e.type === "goal") this.lastTeam = e.team;
    }
    return fresh;
  }

  // ---------------- Tayangan ulang ----------------
  get replay(): ReplayState {
    if (this.playing) return "on";
    const s = this.state;
    return s.phase === "goal" && s.phaseTimer < WIPE_LEAD && this.recorder.hasFrames && !this.skipped ? "wipe" : "off";
  }
  get replayShot(): ReplayShot {
    return this.recorder.shot;
  }
  /** Sisi gawang tempat gol terjadi (+1 kanan, -1 kiri). */
  get replaySide(): 1 | -1 {
    return this.recorder.goalSide;
  }
  skipReplay() {
    if (this.playing) this.endReplay();
  }
  private endReplay() {
    this.playing = false;
    this.skipped = true; // jangan diputar lagi untuk gol yang sama
    this.recorder.clear();
  }

  get count() {
    return this.state.players.length;
  }

  private lastTeam: TeamId | null = null;

  private lerpAt(i: number, cur: Vec): Vec {
    const a = this.alpha;
    // Lompatan jauh (misalnya reset kickoff) tidak diinterpolasi.
    const px = this.prev[i];
    const py = this.prev[i + 1];
    if (Math.abs(cur.x - px) > 3 || Math.abs(cur.y - py) > 3) return cur;
    return { x: px + (cur.x - px) * a, y: py + (cur.y - py) * a };
  }

  playerPos(i: number): Vec {
    if (this.playing) return this.recorder.playerPos(i);
    const p = this.state.players[i];
    if (this.state.phase !== "goal") return this.lerpAt(i * 2, p.pos);
    // Jeda gol: simulasi membekukan pemain, jadi tampilannya dibuat melambat sampai berhenti.
    const slide = COAST * (1 - Math.exp(-this.goalElapsed / COAST));
    const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));
    return {
      x: clamp(p.pos.x + p.vel.x * slide, Math.max(HALF_LENGTH - 0.4, Math.abs(p.pos.x))),
      y: clamp(p.pos.y + p.vel.y * slide, Math.max(HALF_WIDTH - 0.4, Math.abs(p.pos.y))),
    };
  }
  playerSpeed(i: number): number {
    if (this.playing) return this.recorder.playerSpeed(i);
    if (this.state.phase === "fulltime") return 0;
    const v = this.state.players[i].vel;
    const speed = Math.hypot(v.x, v.y);
    return this.state.phase === "goal" ? speed * Math.exp(-this.goalElapsed / COAST) : speed;
  }
  playerFacing(i: number): number {
    return this.playing ? this.recorder.playerFacing(i) : this.state.players[i].facing;
  }
  ballPos(): Vec {
    return this.playing ? this.recorder.ballPos() : this.lerpAt(this.state.players.length * 2, this.state.ball.pos);
  }
  ballHeight(): number {
    return this.playing ? this.recorder.ballHeight() : this.state.ball.height;
  }
  ballVel(): Vec {
    return this.playing ? this.recorder.ballVel() : this.state.ball.vel;
  }

  /** Info tendangan terakhir pemain ke-i, untuk animasi kaki kiri/kanan. */
  kickOf(i: number): { since: number; foot: Foot; power: number } {
    if (this.playing) return this.recorder.kickOf(i);
    const k = this.state.players[i].lastKick;
    return k ? { since: this.state.t - k.t + this.goalElapsed, foot: k.foot, power: k.power } : { since: Infinity, foot: "kanan", power: 0 };
  }

  /** Ganti pemain di tengah laga. Posisi interpolasi pemain baru di-reset agar tidak "meluncur". */
  substitute(outId: string, incoming: PlayerInput): boolean {
    const ok = substitute(this.state, outId, incoming);
    if (ok) {
      this.snapshot();
      // Rekaman berisi pemain lama di slot ini; jangan diputar dengan pemain yang salah.
      if (this.state.phase === "goal") this.endReplay();
      else this.recorder.clear();
    }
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

  /** Seluruh tim pencetak gol merayakan selama jeda setelah gol; lawannya tertunduk. */
  celebrating(playerId: string): boolean {
    return !this.playing && this.state.phase === "goal" && this.goalElapsed > 0.45 && this.state.players.find((p) => p.id === playerId)?.team === this.lastTeam;
  }
}
