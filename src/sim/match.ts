// Mesin pertandingan: fisika, penguasaan bola, gol, dan statistik.
// step() memajukan pertandingan sebanyak DT detik. Tidak tahu apa-apa soal 3D.

import {
  BALL_FRICTION,
  BALL_RADIUS,
  CONTROL_RADIUS,
  DT,
  GOAL_HALF,
  GOAL_PAUSE,
  HALF_LENGTH,
  HALF_WIDTH,
  KICK_COOLDOWN,
  MATCH_DURATION,
  MAX_CONTROL_SPEED,
  PLAYER_ACCEL,
  PLAYER_RADIUS,
  SPRINT_THRESHOLD,
  STAMINA_DRAIN,
  STAMINA_RECOVERY,
  STEAL_RATE,
  TIRED_SPEED_FACTOR,
  WALL_BOUNCE,
} from "./constants";
import { attackDir, dribbleIntent, offBallIntent, onBallDecision, toWorld, type KickIntent } from "./brain";
import { random } from "./rng";
import type { MatchEventType, MatchState, Player, Role, Tactics, TeamId, TeamStats, Vec } from "./types";
import { add, clamp, dist, len, limit, norm, scale, sub, v } from "./vec";

export const DEFAULT_TACTICS: Tactics = { defensiveLine: 0.5, pressing: 0.5, width: 0.5, directness: 0.5 };

/** Formasi futsal 1-2-1-1 (koordinat ternormalisasi). */
const FORMATION: { role: Role; number: number; base: Vec }[] = [
  { role: "GK", number: 1, base: v(0.03, 0) },
  { role: "DEF", number: 2, base: v(0.24, -0.45) },
  { role: "DEF", number: 3, base: v(0.24, 0.45) },
  { role: "MID", number: 8, base: v(0.47, 0) },
  { role: "FWD", number: 9, base: v(0.7, 0) },
];

const emptyStats = (): TeamStats => ({ goals: 0, shots: 0, passes: 0, steals: 0, saves: 0, possession: 0 });

export function createMatch(seed = 1, tactics?: Partial<Record<TeamId, Tactics>>): MatchState {
  const players: Player[] = [];
  for (const team of ["home", "away"] as TeamId[]) {
    for (const f of FORMATION) {
      players.push({
        id: `${team}-${f.number}`,
        team,
        role: f.role,
        number: f.number,
        base: f.base,
        pos: v(0, 0),
        vel: v(0, 0),
        facing: 0,
        cooldown: 0,
        thinkTimer: 0,
        stamina: 1,
      });
    }
  }
  const state: MatchState = {
    t: 0,
    phase: "play",
    phaseTimer: 0,
    players,
    ball: { pos: v(0, 0), vel: v(0, 0), height: 0, owner: null, lastTouch: null },
    tactics: {
      home: { ...DEFAULT_TACTICS, ...tactics?.home },
      away: { ...DEFAULT_TACTICS, ...tactics?.away },
    },
    stats: { home: emptyStats(), away: emptyStats() },
    events: [],
    rng: seed >>> 0,
    kickoffTeam: "home",
  };
  resetKickoff(state);
  return state;
}

function log(s: MatchState, type: MatchEventType, team: TeamId, player: string, other?: string) {
  s.events.push({ t: s.t, type, team, player, other });
}

/** Semua pemain kembali ke separuh lapangan sendiri, bola di tengah untuk tim yang kickoff. */
function resetKickoff(s: MatchState) {
  for (const p of s.players) {
    const kicker = p.team === s.kickoffTeam && p.role === "FWD";
    const n = kicker ? v(0.49, 0) : v(Math.min(p.base.x, 0.42), p.base.y);
    p.pos = toWorld(p.team, n);
    p.vel = v(0, 0);
    p.facing = p.team === "home" ? 0 : Math.PI;
    p.cooldown = 0;
    p.thinkTimer = 0.6;
  }
  const kicker = s.players.find((p) => p.team === s.kickoffTeam && p.role === "FWD")!;
  s.ball = { pos: v(0, 0), vel: v(0, 0), height: 0, owner: kicker.id, lastTouch: kicker.id };
  log(s, "kickoff", kicker.team, kicker.id);
}

// ---------------------------------------------------------------------------

function movePlayer(p: Player, target: Vec, requestedSpeed: number, s: MatchState) {
  // Pemain lelah tidak bisa berlari secepat biasanya.
  const maxSpeed = requestedSpeed * (TIRED_SPEED_FACTOR + (1 - TIRED_SPEED_FACTOR) * p.stamina);
  const toTarget = sub(target, p.pos);
  const d = len(toTarget);
  // Melambat saat hampir sampai (arrive).
  const speed = d < 1.5 ? maxSpeed * (d / 1.5) : maxSpeed;
  let desired = scale(norm(toTarget), speed);

  // Jaga jarak dengan rekan setim agar tidak bergerombol.
  for (const o of s.players) {
    if (o === p || o.team !== p.team) continue;
    const gap = dist(o.pos, p.pos);
    if (gap < 1.8 && gap > 1e-6) desired = add(desired, scale(norm(sub(p.pos, o.pos)), (1.8 - gap) * 3));
  }

  const steer = limit(sub(desired, p.vel), PLAYER_ACCEL * DT);
  p.vel = limit(add(p.vel, steer), maxSpeed);
  p.pos = add(p.pos, scale(p.vel, DT));
  p.pos.x = clamp(p.pos.x, -HALF_LENGTH + PLAYER_RADIUS, HALF_LENGTH - PLAYER_RADIUS);
  p.pos.y = clamp(p.pos.y, -HALF_WIDTH + PLAYER_RADIUS, HALF_WIDTH - PLAYER_RADIUS);
  const speedNow = len(p.vel);
  if (speedNow > 0.3) p.facing = Math.atan2(p.vel.y, p.vel.x);

  // Stamina: sprint menguras, jogging memulihkan. Kiper tidak terpengaruh.
  if (p.role !== "GK") {
    if (speedNow > SPRINT_THRESHOLD) p.stamina -= (speedNow - SPRINT_THRESHOLD) * STAMINA_DRAIN * DT;
    else if (speedNow < SPRINT_THRESHOLD * 0.7) p.stamina += STAMINA_RECOVERY * DT;
    p.stamina = clamp(p.stamina, 0, 1);
  }
}

/** Pemain tidak boleh saling tembus. */
function separatePlayers(s: MatchState) {
  const min = PLAYER_RADIUS * 2;
  for (let i = 0; i < s.players.length; i++) {
    for (let j = i + 1; j < s.players.length; j++) {
      const a = s.players[i];
      const b = s.players[j];
      const d = dist(a.pos, b.pos);
      if (d < min && d > 1e-6) {
        const push = scale(norm(sub(a.pos, b.pos)), (min - d) / 2);
        a.pos = add(a.pos, push);
        b.pos = sub(b.pos, push);
      }
    }
  }
}

function kick(s: MatchState, p: Player, intent: KickIntent) {
  s.ball.owner = null;
  s.ball.lastTouch = p.id;
  s.ball.vel = scale(intent.dir, intent.speed);
  // Bola mulai sedikit di depan kaki agar tidak langsung "menempel" lagi.
  s.ball.pos = add(p.pos, scale(intent.dir, PLAYER_RADIUS + BALL_RADIUS + 0.15));
  s.ball.height = intent.kind === "shot" ? 0.5 : intent.speed > 14 ? 0.9 : 0.1;
  p.cooldown = KICK_COOLDOWN;
  if (intent.kind === "shot") {
    s.stats[p.team].shots++;
    log(s, "shot", p.team, p.id);
  } else {
    s.stats[p.team].passes++;
    log(s, "pass", p.team, p.id, intent.receiver);
  }
}

function lastShot(s: MatchState) {
  for (let i = s.events.length - 1; i >= 0; i--) {
    const e = s.events[i];
    if (s.t - e.t > 1.5) return null;
    if (e.type === "shot") return e;
  }
  return null;
}

function updateBallControl(s: MatchState) {
  const ball = s.ball;

  if (ball.owner) {
    const owner = s.players.find((p) => p.id === ball.owner)!;
    // Lawan yang menempel bisa merebut bola.
    for (const o of s.players) {
      if (o.team === owner.team || o.cooldown > 0) continue;
      if (dist(o.pos, ball.pos) < CONTROL_RADIUS && random(s) < STEAL_RATE * DT) {
        ball.owner = o.id;
        ball.lastTouch = o.id;
        owner.cooldown = 0.8;
        o.thinkTimer = 0.3;
        s.stats[o.team].steals++;
        log(s, "steal", o.team, o.id, owner.id);
        return;
      }
    }
    return;
  }

  // Bola bebas: pemain terdekat dalam jangkauan menguasainya.
  const speed = len(ball.vel);
  let best: Player | null = null;
  let bestD = Infinity;
  for (const p of s.players) {
    if (p.cooldown > 0) continue;
    const reach = p.role === "GK" ? CONTROL_RADIUS + 0.35 : CONTROL_RADIUS;
    const d = dist(p.pos, ball.pos);
    if (d > reach) continue;
    if (speed > MAX_CONTROL_SPEED) {
      // Bola terlalu kencang: pemain biasa jarang bisa mengontrol, kiper kadang gagal menangkap.
      const catchChance = p.role === "GK" ? 0.55 : 0.12;
      if (random(s) > catchChance) {
        // Gagal: bola memantul dari badan, sedikit berbelok dan melambat.
        if (p.role === "GK") {
          p.cooldown = 0.3;
          ball.vel = scale({ x: ball.vel.x * 0.6, y: ball.vel.y + (random(s) - 0.5) * 8 }, 0.7);
          ball.lastTouch = p.id;
        }
        continue;
      }
    }
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (!best) return;

  const shot = lastShot(s);
  if (best.role === "GK" && shot && shot.team !== best.team) {
    s.stats[best.team].saves++;
    log(s, "save", best.team, best.id, shot.player);
  }
  ball.owner = best.id;
  ball.lastTouch = best.id;
  ball.height = 0;
  best.thinkTimer = 0.2 + random(s) * 0.2;
}

function updateBallPhysics(s: MatchState) {
  const ball = s.ball;
  if (ball.owner) {
    const owner = s.players.find((p) => p.id === ball.owner)!;
    const ahead = { x: Math.cos(owner.facing), y: Math.sin(owner.facing) };
    ball.pos = add(owner.pos, scale(ahead, PLAYER_RADIUS + BALL_RADIUS + 0.05));
    ball.vel = { ...owner.vel };
    return;
  }

  ball.pos = add(ball.pos, scale(ball.vel, DT));
  ball.vel = scale(ball.vel, Math.exp(-BALL_FRICTION * DT));
  ball.height = Math.max(0, ball.height - DT * 1.2);

  // Gol?
  if (Math.abs(ball.pos.x) > HALF_LENGTH && Math.abs(ball.pos.y) < GOAL_HALF) {
    const scorer: TeamId = ball.pos.x > 0 ? "home" : "away";
    s.stats[scorer].goals++;
    const touch = s.players.find((p) => p.id === ball.lastTouch);
    log(s, "goal", scorer, touch?.id ?? "", touch && touch.team !== scorer ? "own-goal" : undefined);
    s.phase = "goal";
    s.phaseTimer = GOAL_PAUSE;
    s.kickoffTeam = scorer === "home" ? "away" : "home";
    ball.vel = scale(ball.vel, 0.2);
    return;
  }

  // Pantulan pagar samping & pagar belakang (di luar mulut gawang).
  const maxY = HALF_WIDTH - BALL_RADIUS;
  if (Math.abs(ball.pos.y) > maxY) {
    ball.pos.y = Math.sign(ball.pos.y) * maxY;
    ball.vel.y *= -WALL_BOUNCE;
  }
  const maxX = HALF_LENGTH - BALL_RADIUS;
  if (Math.abs(ball.pos.x) > maxX && Math.abs(ball.pos.y) >= GOAL_HALF) {
    ball.pos.x = Math.sign(ball.pos.x) * maxX;
    ball.vel.x *= -WALL_BOUNCE;
  }
}

/** Majukan pertandingan satu langkah (DT detik). Mengubah state di tempat. */
export function step(s: MatchState) {
  if (s.phase === "fulltime") return;
  if (s.phase === "goal") {
    s.phaseTimer -= DT;
    // Bola tetap meluncur pelan ke jaring selama selebrasi.
    s.ball.pos = add(s.ball.pos, scale(s.ball.vel, DT));
    s.ball.vel = scale(s.ball.vel, Math.exp(-3 * DT));
    if (s.phaseTimer <= 0) {
      s.phase = "play";
      resetKickoff(s);
    }
    return;
  }

  s.t += DT;
  if (s.t >= MATCH_DURATION) {
    s.phase = "fulltime";
    return;
  }

  for (const p of s.players) {
    p.cooldown = Math.max(0, p.cooldown - DT);
    p.thinkTimer = Math.max(0, p.thinkTimer - DT);
  }

  // Keputusan & gerakan setiap pemain.
  for (const p of s.players) {
    if (s.ball.owner === p.id) {
      if (p.thinkTimer <= 0) {
        p.thinkTimer = 0.25;
        const intent = onBallDecision(s, p);
        if (intent) {
          kick(s, p, intent);
          const move = offBallIntent(s, p);
          movePlayer(p, move.target, move.speed, s);
          continue;
        }
      }
      const d = dribbleIntent(s, p);
      movePlayer(p, d.target, d.speed, s);
    } else {
      const move = offBallIntent(s, p);
      movePlayer(p, move.target, move.speed, s);
    }
  }
  separatePlayers(s);

  updateBallControl(s);
  updateBallPhysics(s);

  const holder = s.ball.owner ?? s.ball.lastTouch;
  const team = s.players.find((p) => p.id === holder)?.team;
  if (team) s.stats[team].possession += DT;
}

/** Jalankan pertandingan sampai selesai tanpa tampilan (untuk pengujian & statistik). */
export function simulateFull(seed: number, tactics?: Partial<Record<TeamId, Tactics>>): MatchState {
  const s = createMatch(seed, tactics);
  while (s.phase !== "fulltime") step(s);
  return s;
}

export const minuteOf = (t: number, displayMinutes: number) => Math.floor((t / MATCH_DURATION) * displayMinutes);
export { attackDir };
