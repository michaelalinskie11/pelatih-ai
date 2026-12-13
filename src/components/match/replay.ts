import type { Foot, Vec } from "@/sim/types";

// Perekam tayangan ulang. Yang direkam adalah apa yang TERLIHAT (posisi, arah, tendangan),
// bukan keadaan simulasi, jadi memutar ulang tidak mungkin mengubah jalannya laga.

/** Nilai per pemain: x, y, arah, kecepatan, detik sejak tendangan, kaki (0 kanan/1 kiri), tenaga. */
const PER_PLAYER = 7;
/** Nilai bola: x, y, tinggi, vx, vy. */
const BALL = 5;

const BEFORE_GOAL = 2.9;
export const AFTER_GOAL = 0.6;
/** Detik sebelum gol saat gerak lambat & kamera belakang gawang dimulai. */
const SLOW_FROM = 0.85;

interface Frame {
  time: number;
  v: Float32Array;
}

export interface ReplaySource {
  count: number;
  playerPos(i: number): Vec;
  playerFacing(i: number): number;
  playerSpeed(i: number): number;
  kickOf(i: number): { since: number; foot: Foot; power: number };
  ballPos(): Vec;
  ballHeight(): number;
  ballVel(): Vec;
}

export type ReplayShot = "samping" | "belakang-gawang";

export class ReplayRecorder {
  private frames: Frame[] = [];
  private goalTime = 0;
  private cursor = 0;
  private idx = 0;
  private mix = 0;
  /** Sisi gawang tempat gol terjadi: +1 (kanan) atau -1 (kiri). */
  goalSide: 1 | -1 = 1;

  clear() {
    this.frames = [];
  }

  get hasFrames() {
    return this.frames.length > 30;
  }

  record(time: number, src: ReplaySource) {
    const size = src.count * PER_PLAYER + BALL;
    const old = this.frames.length && this.frames[0].time < time - BEFORE_GOAL - AFTER_GOAL ? this.frames.shift() : undefined;
    const v = old && old.v.length === size ? old.v : new Float32Array(size);
    for (let i = 0; i < src.count; i++) {
      const p = src.playerPos(i);
      const k = src.kickOf(i);
      v.set([p.x, p.y, src.playerFacing(i), src.playerSpeed(i), Math.min(k.since, 99), k.foot === "kiri" ? 1 : 0, k.power], i * PER_PLAYER);
    }
    const b = src.ballPos();
    const bv = src.ballVel();
    v.set([b.x, b.y, src.ballHeight(), bv.x, bv.y], src.count * PER_PLAYER);
    this.frames.push({ time, v });
  }

  markGoal(time: number, ballX: number) {
    this.goalTime = time;
    this.goalSide = ballX >= 0 ? 1 : -1;
  }

  start() {
    this.cursor = Math.max(this.frames[0].time, this.goalTime - BEFORE_GOAL);
    this.idx = 0;
    this.seek();
  }

  get shot(): ReplayShot {
    return this.cursor < this.goalTime - SLOW_FROM ? "samping" : "belakang-gawang";
  }

  /** Kecepatan putar: nyaris normal saat membangun serangan, lambat saat bola menuju gawang. */
  get rate(): number {
    return this.shot === "samping" ? 0.8 : 0.32;
  }

  /** Majukan pemutaran. Mengembalikan false jika sudah selesai. */
  advance(dt: number): boolean {
    this.cursor += dt * this.rate;
    this.seek();
    return this.cursor < this.frames[this.frames.length - 1].time;
  }

  private seek() {
    const f = this.frames;
    while (this.idx < f.length - 2 && f[this.idx + 1].time <= this.cursor) this.idx++;
    const a = f[this.idx];
    const b = f[this.idx + 1];
    this.mix = Math.max(0, Math.min(1, (this.cursor - a.time) / Math.max(1e-6, b.time - a.time)));
  }

  private at(k: number): number {
    const a = this.frames[this.idx].v[k];
    return a + (this.frames[this.idx + 1].v[k] - a) * this.mix;
  }
  /** Tanpa interpolasi, untuk nilai yang bisa melompat (arah hadap, kaki). */
  private raw(k: number): number {
    return this.frames[this.idx].v[k];
  }

  playerPos(i: number): Vec {
    return { x: this.at(i * PER_PLAYER), y: this.at(i * PER_PLAYER + 1) };
  }
  playerFacing(i: number) {
    return this.raw(i * PER_PLAYER + 2);
  }
  playerSpeed(i: number) {
    return this.at(i * PER_PLAYER + 3);
  }
  kickOf(i: number): { since: number; foot: Foot; power: number } {
    const o = i * PER_PLAYER;
    return { since: this.raw(o + 4) + (this.cursor - this.frames[this.idx].time), foot: this.raw(o + 5) ? "kiri" : "kanan", power: this.raw(o + 6) };
  }
  private get ballAt() {
    return this.frames[0].v.length - BALL;
  }
  ballPos(): Vec {
    return { x: this.at(this.ballAt), y: this.at(this.ballAt + 1) };
  }
  ballHeight() {
    return this.at(this.ballAt + 2);
  }
  ballVel(): Vec {
    return { x: this.raw(this.ballAt + 3) * this.rate, y: this.raw(this.ballAt + 4) * this.rate };
  }
}
