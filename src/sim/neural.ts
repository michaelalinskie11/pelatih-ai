// Otak hasil reinforcement learning (Fase 3), dijalankan langsung di browser.
// Dilatih oleh rl/train.py. Jaringannya kecil (2 lapis x 128), jadi cukup perkalian matriks biasa.
// observe() di sini HARUS sama persis dengan Futsal.observe() di rl/futsal.py: keduanya
// dibandingkan angka demi angka oleh scripts/test-neural.ts.

import { attackDir } from "./brain";
import { DRIBBLE_SPEED, GOAL_HALF, HALF_LENGTH, HALF_WIDTH, MAX_SHOT_DISTANCE, PASS_SPEED_MAX, PASS_SPEED_MIN, PLAYER_MAX_SPEED, SHOT_SPEED } from "./constants";
import { passErrorFactor, shotErrorFactor, shotPowerFactor } from "./attributes";
import type { KickIntent, MoveIntent } from "./brain";
import { random, randRange } from "./rng";
import type { MatchState, Player } from "./types";
import { add, clamp, dist, distToSegment, fromAngle, scale, sub, v } from "./vec";

const N_MOVE = 17;
const N_KICK = 8;
const JOG = 4.5;
const SHOT_AIM = [-0.75, 0, 0.75];
/** Jumlah angka yang dilihat satu pemain. */
export const OBS_SIZE = 70;
/** Otak mengambil keputusan setiap sekian langkah simulasi (7,5 kali per detik). */
export const FRAME_SKIP = 8;

interface Layer {
  inputs: number;
  outputs: number;
  weight: Float32Array;
  bias: Float32Array;
}

export interface NeuralBrain {
  layers: Layer[];
}

/** Format berkas di public/models/otak/*.json: bobot float32 dalam base64, urut lapis demi lapis. */
export interface BrainFile {
  sizes: number[];
  weights: string;
}

export function decodeBrain(file: BrainFile): NeuralBrain {
  const bytes = Uint8Array.from(atob(file.weights), (c) => c.charCodeAt(0));
  const all = new Float32Array(bytes.buffer);
  const layers: Layer[] = [];
  let at = 0;
  for (let i = 0; i + 1 < file.sizes.length; i++) {
    const [inputs, outputs] = [file.sizes[i], file.sizes[i + 1]];
    const weight = all.subarray(at, (at += inputs * outputs));
    const bias = all.subarray(at, (at += outputs));
    layers.push({ inputs, outputs, weight, bias });
  }
  if (at !== all.length || file.sizes[0] !== OBS_SIZE || file.sizes.at(-1) !== N_MOVE + N_KICK) throw new Error("Berkas otak tidak cocok dengan versi permainan ini.");
  return { layers };
}

/** Hasil mentah jaringan: 17 angka gerak lalu 8 angka bola. */
export function forward(brain: NeuralBrain, obs: ArrayLike<number>): Float32Array {
  let x: ArrayLike<number> = obs;
  let out = new Float32Array(0);
  brain.layers.forEach((l, li) => {
    out = new Float32Array(l.outputs);
    for (let o = 0; o < l.outputs; o++) {
      let sum = l.bias[o];
      const row = o * l.inputs;
      for (let i = 0; i < l.inputs; i++) sum += l.weight[row + i] * x[i];
      out[o] = li < brain.layers.length - 1 ? Math.tanh(sum) : sum;
    }
    x = out;
  });
  return out;
}

/** Yang dilihat satu pemain, dari sudut pandang timnya (selalu menyerang ke +x). */
export function observe(s: MatchState, index: number): number[] {
  const p = s.players[index];
  const d = attackDir(p.team);
  const teamStart = index < 5 ? 0 : 5;
  const slot = index - teamStart;
  const mates = s.players.slice(teamStart, teamStart + 5).filter((o) => o !== p);
  const foes = s.players.slice(5 - teamStart, 10 - teamStart);
  // Kiper lawan selalu pertama, sisanya dari yang terdekat.
  const opps = [foes[0], ...foes.slice(1).sort((a, b) => dist(a.pos, p.pos) - dist(b.pos, p.pos))];
  const owner = s.ball.owner ? s.players.find((o) => o.id === s.ball.owner) : undefined;
  const mine = owner === p;
  const goal = v(d * HALF_LENGTH, 0);
  const leads = mates.map((m) => add(m.pos, scale(m.vel, 0.4)));
  const centered = (value: number) => (value - 70) / 30;
  const flag = (b: boolean) => (b ? 1 : 0);
  return [
    ...[1, 2, 3, 4].map((k) => flag(slot === k)),
    (p.pos.x * d) / HALF_LENGTH,
    (p.pos.y * d) / HALF_WIDTH,
    (p.vel.x * d) / PLAYER_MAX_SPEED,
    (p.vel.y * d) / PLAYER_MAX_SPEED,
    p.stamina,
    centered(p.attrs.pace),
    centered(p.attrs.shooting),
    centered(p.attrs.passing),
    flag(mine),
    flag(mine && p.thinkTimer <= 0),
    flag(!!owner && owner.team === p.team),
    flag(!!owner && owner.team !== p.team),
    (s.ball.pos.x * d) / HALF_LENGTH,
    (s.ball.pos.y * d) / HALF_WIDTH,
    ((s.ball.pos.x - p.pos.x) * d) / 10,
    ((s.ball.pos.y - p.pos.y) * d) / 10,
    (s.ball.vel.x * d) / 10,
    (s.ball.vel.y * d) / 10,
    ((goal.x - p.pos.x) * d) / HALF_LENGTH,
    ((goal.y - p.pos.y) * d) / HALF_LENGTH,
    dist(goal, p.pos) / HALF_LENGTH,
    Math.min(2, ...opps.slice(1).map((o) => distToSegment(o.pos, p.pos, goal))) / 2,
    ...mates.flatMap((m) => [((m.pos.x - p.pos.x) * d) / 10, ((m.pos.y - p.pos.y) * d) / 10]),
    ...mates.flatMap((m) => [(m.vel.x * d) / PLAYER_MAX_SPEED, (m.vel.y * d) / PLAYER_MAX_SPEED]),
    ...leads.map((to) => Math.min(3, ...opps.map((o) => distToSegment(o.pos, p.pos, to))) / 3),
    ...leads.map((to) => Math.min(4, ...opps.map((o) => dist(o.pos, to))) / 4),
    ...opps.flatMap((o) => [((o.pos.x - p.pos.x) * d) / 10, ((o.pos.y - p.pos.y) * d) / 10]),
    ...opps.flatMap((o) => [(o.vel.x * d) / PLAYER_MAX_SPEED, (o.vel.y * d) / PLAYER_MAX_SPEED]),
  ];
}

function sample(s: MatchState, logits: Float32Array, from: number, to: number): number {
  let max = -Infinity;
  for (let i = from; i < to; i++) max = Math.max(max, logits[i]);
  let total = 0;
  for (let i = from; i < to; i++) total += Math.exp(logits[i] - max);
  let r = random(s) * total;
  for (let i = from; i < to; i++) {
    r -= Math.exp(logits[i] - max);
    if (r <= 0) return i - from;
  }
  return to - from - 1;
}

export interface NeuralAction {
  move: number;
  kick: number;
}

/** Pilih aksi satu pemain. Menendang hanya mungkin jika ia memegang bola dan siap. */
export function decide(s: MatchState, index: number, brain: NeuralBrain): NeuralAction {
  const p = s.players[index];
  const out = forward(brain, observe(s, index));
  const ready = s.ball.owner === p.id && p.thinkTimer <= 0;
  // Menembak hanya dari jarak yang wajar.
  if (dist(p.pos, v(attackDir(p.team) * HALF_LENGTH, 0)) > MAX_SHOT_DISTANCE) out.fill(-1e9, N_MOVE + 1, N_MOVE + 4);
  return { move: sample(s, out, 0, N_MOVE), kick: ready ? sample(s, out, N_MOVE, N_MOVE + N_KICK) : 0 };
}

export function neuralMove(s: MatchState, p: Player, move: number): MoveIntent {
  const sprint = move > 8;
  const speed = sprint ? PLAYER_MAX_SPEED : JOG;
  const d = attackDir(p.team);
  const dir = move === 0 ? v(0, 0) : scale(fromAngle(((move - 1) % 8) * (Math.PI / 4)), d);
  // Saat membawa bola, batas kecepatannya sama dengan pemain berotak aturan.
  return { target: add(p.pos, scale(dir, 3)), speed: s.ball.owner === p.id ? Math.min(speed, DRIBBLE_SPEED) : speed };
}

/** Ubah aksi bola (1-3 tembak, 4-7 umpan) menjadi tendangan, dengan kesalahan arah yang sama seperti otak aturan. */
export function neuralKick(s: MatchState, index: number, kick: number): KickIntent | null {
  if (kick === 0) return null;
  const p = s.players[index];
  const d = attackDir(p.team);
  if (kick < 4) {
    const goal = v(d * HALF_LENGTH, 0);
    const base = sub(v(goal.x, SHOT_AIM[kick - 1] * GOAL_HALF * d), p.pos);
    const error = (random(s) - 0.5) * (0.06 + dist(goal, p.pos) * 0.012) * shotErrorFactor(p.attrs);
    return { kind: "shot", dir: fromAngle(Math.atan2(base.y, base.x) + error), speed: SHOT_SPEED * shotPowerFactor(p.attrs) * randRange(s, 0.85, 1.05) };
  }
  const start = index < 5 ? 0 : 5;
  const r = s.players.slice(start, start + 5).filter((o) => o !== p)[kick - 4];
  const base = sub(add(r.pos, scale(r.vel, 0.4)), p.pos);
  const error = (random(s) - 0.5) * 0.08 * passErrorFactor(p.attrs);
  return {
    kind: "pass",
    dir: fromAngle(Math.atan2(base.y, base.x) + error),
    speed: clamp(PASS_SPEED_MIN + Math.hypot(base.x, base.y) * 0.45, PASS_SPEED_MIN, PASS_SPEED_MAX),
    receiver: r.id,
  };
}
