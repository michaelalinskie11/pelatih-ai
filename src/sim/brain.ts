// "Otak" pemain berbasis aturan (AI klasik game).
// Di Fase 4, otak ini akan diadu dengan otak hasil reinforcement learning.

import {
  BOX_DEPTH,
  DRIBBLE_SPEED,
  ESCAPE_DISTANCE,
  FIELD_LENGTH,
  GK_MAX_SPEED,
  GOAL_HALF,
  HALF_LENGTH,
  HALF_WIDTH,
  KEEPER_RUSH_DISTANCE,
  LINE_SHIFT,
  PASS_SPEED_MAX,
  PASS_SPEED_MIN,
  PLAYER_MAX_SPEED,
  POSITION_FAR,
  POSITION_JOG,
  PRESS_SLOPE,
  SHOT_SLOPE,
  SHOT_SPEED,
  THROUGH_BALL,
} from "./constants";
import { passErrorFactor, shotErrorFactor, shotPowerFactor } from "./attributes";
import { random, randRange } from "./rng";
import type { MatchState, Player, TeamId, Vec } from "./types";
import { add, clamp, dist, distToSegment, fromAngle, norm, scale, sub, v } from "./vec";

// ---------------------------------------------------------------------------
// Koordinat ternormalisasi per tim: x 0 = gawang sendiri, 1 = gawang lawan; y -1..1.
// Dengan ini, satu set aturan berlaku untuk kedua tim.
// ---------------------------------------------------------------------------

export const attackDir = (team: TeamId) => (team === "home" ? 1 : -1);

export function toWorld(team: TeamId, n: Vec): Vec {
  const d = attackDir(team);
  return v(d * (-HALF_LENGTH + n.x * FIELD_LENGTH), d * n.y * HALF_WIDTH);
}

export function toNorm(team: TeamId, p: Vec): Vec {
  const d = attackDir(team);
  return v((d * p.x + HALF_LENGTH) / FIELD_LENGTH, (d * p.y) / HALF_WIDTH);
}

export const opponentGoal = (team: TeamId): Vec => v(attackDir(team) * HALF_LENGTH, 0);
export const ownGoal = (team: TeamId): Vec => v(-attackDir(team) * HALF_LENGTH, 0);

export interface MoveIntent {
  target: Vec;
  speed: number;
}

export type KickIntent =
  | { kind: "shot"; dir: Vec; speed: number }
  | { kind: "pass"; dir: Vec; speed: number; receiver: string };

const teammates = (s: MatchState, p: Player) => s.players.filter((o) => o.team === p.team && o.id !== p.id);
const opponents = (s: MatchState, p: Player) => s.players.filter((o) => o.team !== p.team);

/** Posisi bola sebentar lagi (untuk mengejar bola dengan cerdas, bukan ke posisinya sekarang). */
function predictBall(s: MatchState, seconds: number): Vec {
  return add(s.ball.pos, scale(s.ball.vel, seconds));
}

// ---------------------------------------------------------------------------
// Tanpa bola: ke mana bergerak?
// ---------------------------------------------------------------------------

/** Posisi formasi yang bergeser mengikuti bola dan dipengaruhi taktik. */
export function formationSpot(s: MatchState, p: Player, attacking: boolean): Vec {
  const t = s.tactics[p.team];
  const ball = toNorm(p.team, s.ball.pos);

  // Seluruh tim bergeser maju/mundur mengikuti bola.
  let x = p.base.x + (ball.x - 0.5) * 0.55;
  // Garis pertahanan tinggi = semua pemain lebih maju.
  x += (t.defensiveLine - 0.5) * (p.role === "FWD" ? 0.12 : LINE_SHIFT);
  if (attacking) x += p.role === "DEF" ? 0.06 : 0.12;

  // Lebar formasi hanya berlaku saat menguasai bola ("melebar saat menyerang, rapat saat bertahan").
  // Tanpa bola, semua tim kembali ke bentuk kompak yang sama.
  const widthScale = attacking ? 0.55 + t.width * 0.9 : 0.8;
  const y = p.base.y * widthScale + ball.y * 0.3;

  return toWorld(p.team, v(clamp(x, 0.08, 0.93), clamp(y, -0.9, 0.9)));
}

/** Urutan pemain lapangan (bukan kiper) tim ini dari yang paling dekat ke bola. */
function chaseOrder(s: MatchState, team: TeamId): Player[] {
  const target = predictBall(s, 0.35);
  return s.players
    .filter((o) => o.team === team && o.role !== "GK" && o.cooldown <= 0)
    .sort((a, b) => dist(a.pos, target) - dist(b.pos, target));
}

function keeperIntent(s: MatchState, p: Player): MoveIntent {
  const goal = ownGoal(p.team);
  const ballN = toNorm(p.team, s.ball.pos);
  const ballFree = s.ball.owner === null;
  const nearGoal = ballN.x < BOX_DEPTH / FIELD_LENGTH + 0.02 && Math.abs(s.ball.pos.y) < 6.5;

  // Bola bebas di area kiper: sambar.
  if (ballFree && nearGoal) {
    return { target: predictBall(s, 0.15), speed: GK_MAX_SPEED };
  }
  // Lawan membawa bola di depan gawang: keluar dan persempit ruang tembaknya.
  const owner = s.ball.owner ? s.players.find((o) => o.id === s.ball.owner) : undefined;
  if (owner && owner.team !== p.team && dist(s.ball.pos, goal) < KEEPER_RUSH_DISTANCE) {
    return { target: s.ball.pos, speed: GK_MAX_SPEED };
  }
  // Selain itu: berdiri di garis antara bola dan tengah gawang.
  const toBall = norm(sub(s.ball.pos, goal));
  const spot = add(goal, scale(toBall, 1.3));
  spot.y = clamp(spot.y, -GOAL_HALF - 0.3, GOAL_HALF + 0.3);
  return { target: spot, speed: GK_MAX_SPEED };
}

/**
 * Penjagaan bek: dua penyerang lawan yang paling dekat ke gawang kita dibagi ke dua bek (yang terdekat
 * mengambil yang paling berbahaya). Saat kita menguasai bola, cukup satu bek yang menjaga penyerang terdepan.
 * Ditambahkan setelah otak RL pertama menang telak hanya dengan menaruh penyerang di samping kiper kita.
 */
function markIntent(s: MatchState, p: Player, spot: Vec, attacking: boolean): MoveIntent | null {
  if (p.role !== "DEF") return null;
  const goal = ownGoal(p.team);
  const threats = opponents(s, p)
    .filter((o) => o.role !== "GK")
    .sort((a, b) => dist(a.pos, goal) - dist(b.pos, goal));
  const partner = s.players.find((o) => o.team === p.team && o.role === "DEF" && o.id !== p.id);
  const closest = !partner || dist(p.pos, threats[0].pos) <= dist(partner.pos, threats[0].pos);
  if (attacking && !closest) return null;
  const mark = threats[closest ? 0 : 1];
  // Hanya jika ia sudah berada di belakang posisi formasi kita.
  if (toNorm(p.team, mark.pos).x > toNorm(p.team, spot).x - 0.02) return null;
  return { target: add(mark.pos, norm(sub(goal, mark.pos))), speed: PLAYER_MAX_SPEED * 0.95 };
}

export function offBallIntent(s: MatchState, p: Player): MoveIntent {
  if (p.role === "GK") return keeperIntent(s, p);

  const owner = s.ball.owner ? s.players.find((o) => o.id === s.ball.owner) : undefined;
  const weHaveBall = owner?.team === p.team;
  const t = s.tactics[p.team];

  if (!weHaveBall) {
    const order = chaseOrder(s, p.team);
    const ballN = toNorm(p.team, s.ball.pos);
    const isFirst = order[0]?.id === p.id;
    // Pemain kedua ikut menekan jika pressing tinggi dan bola di wilayah lawan,
    // atau jika bola sudah masuk sepertiga pertahanan sendiri.
    const pressHigh = t.pressing > 0.55 && ballN.x > 0.5;
    const danger = ballN.x < 0.33;
    const isSecond = order[1]?.id === p.id && (pressHigh || danger);
    if (isFirst || isSecond) {
      const urgency = 0.875 + (t.pressing - 0.5) * PRESS_SLOPE;
      return { target: predictBall(s, 0.3), speed: PLAYER_MAX_SPEED * urgency };
    }
  }

  const spot = formationSpot(s, p, weHaveBall);
  // Menggeser posisi cukup jogging; berlari kencang hanya jika posisinya masih jauh.
  return markIntent(s, p, spot, weHaveBall) ?? { target: spot, speed: PLAYER_MAX_SPEED * (dist(p.pos, spot) > POSITION_FAR ? 0.8 : POSITION_JOG) };
}

// ---------------------------------------------------------------------------
// Dengan bola: menggiring, mengoper, atau menembak?
// ---------------------------------------------------------------------------

/** Arah menggiring: ke gawang lawan sambil menghindari lawan terdekat. */
export function dribbleIntent(s: MatchState, p: Player): MoveIntent {
  const goal = opponentGoal(p.team);
  let dir = norm(sub(goal, p.pos));
  for (const o of opponents(s, p)) {
    const d = dist(o.pos, p.pos);
    if (d < 3.5) {
      const away = norm(sub(p.pos, o.pos));
      dir = add(dir, scale(away, (3.5 - d) / 3.5 * 1.4));
    }
  }
  // Jangan menggiring ke pagar.
  if (Math.abs(p.pos.y) > HALF_WIDTH - 2.5) dir.y -= Math.sign(p.pos.y) * 0.8;
  return { target: add(p.pos, scale(norm(dir), 3)), speed: DRIBBLE_SPEED };
}

function pressure(s: MatchState, p: Player): number {
  return Math.min(...opponents(s, p).map((o) => dist(o.pos, p.pos)));
}

/** Titik tujuan umpan: sedikit di depan lari penerima, dan ke ruang kosong di depannya jika tim bermain langsung. */
function passTarget(s: MatchState, p: Player, r: Player): Vec {
  const to = add(r.pos, scale(r.vel, 0.4));
  const push = Math.max(0, s.tactics[p.team].directness - 0.5) * 2 * THROUGH_BALL;
  if (push > 0 && (r.role === "MID" || r.role === "FWD")) to.x = clamp(to.x + attackDir(p.team) * push, -HALF_LENGTH + 4, HALF_LENGTH - 4);
  return to;
}

/** Umpan kiper harus aman: jalurnya terbuka dan penerimanya tidak ditempel lawan. */
function safeForKeeper(s: MatchState, p: Player, r: Player): boolean {
  const to = passTarget(s, p, r);
  return opponents(s, p).every((o) => distToSegment(o.pos, p.pos, to) > 1.5 && dist(o.pos, to) > 2.5);
}

function passScore(s: MatchState, p: Player, r: Player): number {
  const t = s.tactics[p.team];
  const from = p.pos;
  const to = passTarget(s, p, r);
  const d = dist(from, to);
  if (d < 3 || d > 22) return -Infinity;

  const progress = toNorm(p.team, to).x - toNorm(p.team, from).x;
  const opps = opponents(s, p);
  const laneOpen = Math.min(3, ...opps.map((o) => distToSegment(o.pos, from, to))) / 3;
  const space = Math.min(4, ...opps.map((o) => dist(o.pos, to))) / 4;

  let score = progress * (1 + t.directness * 2) + laneOpen * 0.7 + space * 0.5;
  if (laneOpen < 0.25) score -= 1; // jalur umpan tertutup lawan
  if (r.role === "GK") score -= 0.6; // umpan balik ke kiper hanya jika terpaksa
  if (d > 16) score -= 0.3;
  return score;
}

/** Dipanggil beberapa kali per detik untuk pemain yang menguasai bola. */
export function onBallDecision(s: MatchState, p: Player): KickIntent | null {
  const t = s.tactics[p.team];
  const goal = opponentGoal(p.team);
  const toGoal = dist(p.pos, goal);
  const press = pressure(s, p);

  // Kiper: selalu langsung mengoper keluar.
  const keeper = p.role === "GK";

  // 1) Menembak, hanya jika jalur ke gawang cukup terbuka (kiper tidak dihitung).
  const shootRange = 8 + t.directness * 6;
  const angleOk = Math.abs(p.pos.y) < 8;
  if (!keeper && toGoal < shootRange && angleOk) {
    const blockers = opponents(s, p).filter((o) => o.role !== "GK" && distToSegment(o.pos, p.pos, goal) < 0.9).length;
    const chance = blockers > 0 ? 0.05 : toGoal < 6 ? 0.9 : 0.575 + (t.directness - 0.5) * SHOT_SLOPE;
    if (random(s) < chance) {
      // Arahkan ke sudut yang jauh dari kiper.
      const goalie = opponents(s, p).find((o) => o.role === "GK");
      const corner = goalie && goalie.pos.y > 0 ? -1 : 1;
      const aimY = corner * randRange(s, 0.35, 0.85) * GOAL_HALF;
      const aim = v(goal.x, aimY);
      // Makin jauh, makin tidak akurat; penembak hebat lebih akurat dan lebih keras.
      const error = (random(s) - 0.5) * (0.06 + toGoal * 0.012) * shotErrorFactor(p.attrs);
      const base = sub(aim, p.pos);
      const angle = Math.atan2(base.y, base.x) + error;
      return { kind: "shot", dir: fromAngle(angle), speed: SHOT_SPEED * shotPowerFactor(p.attrs) * randRange(s, 0.85, 1.05) };
    }
  }

  // 2) Mengoper.
  let best: { r: Player; score: number } | null = null;
  for (const r of teammates(s, p)) {
    if (keeper && !safeForKeeper(s, p, r)) continue;
    const score = passScore(s, p, r);
    if (!best || score > best.score) best = { r, score };
  }
  const underPressure = press < 2.2 + Math.max(0, 0.5 - t.directness) * 2 * ESCAPE_DISTANCE;
  const wantsPass =
    keeper ||
    (best && best.score > 0.2 && underPressure) ||
    (best && best.score > 0.75 && random(s) < 0.45 + t.directness * 0.2);

  if (best && best.score > -Infinity && wantsPass) {
    const lead = passTarget(s, p, best.r);
    const d = dist(p.pos, lead);
    const speed = clamp(PASS_SPEED_MIN + d * 0.45, PASS_SPEED_MIN, PASS_SPEED_MAX);
    const error = (random(s) - 0.5) * 0.08 * passErrorFactor(p.attrs);
    const base = sub(lead, p.pos);
    return {
      kind: "pass",
      dir: fromAngle(Math.atan2(base.y, base.x) + error),
      speed,
      receiver: best.r.id,
    };
  }

  // Kiper tidak pernah menggiring: buang jauh ke depan jika tidak ada umpan yang bagus.
  if (keeper) {
    const spot = toWorld(p.team, v(0.62, randRange(s, -0.6, 0.6)));
    return { kind: "pass", dir: norm(sub(spot, p.pos)), speed: PASS_SPEED_MAX, receiver: "" };
  }

  // 3) Menggiring (tidak menendang).
  return null;
}
