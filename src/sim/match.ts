// Mesin pertandingan: fisika, penguasaan bola, gol, dan statistik.
// step() memajukan pertandingan sebanyak DT detik. Tidak tahu apa-apa soal 3D.

import {
  BALL_FRICTION,
  BALL_RADIUS,
  BEHIND_TIME,
  BLOCK_RADIUS,
  CONTROL_RADIUS,
  DT,
  FATIGUE_DURATION,
  GOAL_HALF,
  GOAL_PAUSE,
  HALF_LENGTH,
  HALF_WIDTH,
  KEEPER_CATCH,
  KEEPER_REACH,
  KEEPER_STEAL_RATE,
  KICK_COOLDOWN,
  MATCH_DURATION,
  MAX_CONTROL_SPEED,
  FIRST_TOUCH_EASY,
  FIRST_TOUCH_MISS,
  FIRST_TOUCH_RECOVER,
  PLAYER_ACCEL,
  PLAYER_DECEL,
  PLAYER_TURN,
  FREE_TURN_SPEED,
  GK_ACCEL,
  STOP_RADIUS,
  RESUME_RADIUS,
  PLAYER_RADIUS,
  SHOT_COOLDOWN,
  SPRINT_THRESHOLD,
  STAMINA_DRAIN,
  STAMINA_RECOVERY,
  STEAL_RATE,
  TIRED_SPEED_FACTOR,
  WALL_BOUNCE,
  WRONGFOOT_TIME,
} from "./constants";
import { firstTouchFactor, keeperCatchBonus, keeperReachBonus, paceFactor, staminaDrainFactor } from "./attributes";
import { attackDir, dribbleIntent, offBallIntent, onBallDecision, toWorld, type KickIntent } from "./brain";
import { decide, FRAME_SKIP, type NeuralBrain, neuralKick, neuralMove } from "./neural";
import { random } from "./rng";
import {
  AVERAGE_ATTRS,
  type Foot,
  type MatchEventType,
  type MatchState,
  type Player,
  type PlayerInput,
  type Role,
  type Tactics,
  type TeamId,
  type TeamStats,
  type Vec,
} from "./types";
import { add, clamp, dist, len, limit, norm, scale, sub, v } from "./vec";

export const DEFAULT_TACTICS: Tactics = { defensiveLine: 0.5, pressing: 0.5, width: 0.5, directness: 0.5 };

/** Formasi futsal 1-2-1-1 (koordinat ternormalisasi). Urutan slot = urutan susunan pemain. */
export const FORMATION: { role: Role; number: number; base: Vec }[] = [
  { role: "GK", number: 1, base: v(0.03, 0) },
  { role: "DEF", number: 2, base: v(0.24, -0.45) },
  { role: "DEF", number: 3, base: v(0.24, 0.45) },
  { role: "MID", number: 8, base: v(0.47, 0) },
  { role: "FWD", number: 9, base: v(0.7, 0) },
];

const emptyStats = (): TeamStats => ({ goals: 0, shots: 0, passes: 0, steals: 0, saves: 0, possession: 0 });

/** Pemain generik beratribut rata-rata (dipakai skrip uji & jika susunan tidak diberikan). */
const genericLineup = (): PlayerInput[] =>
  FORMATION.map((f) => ({ id: `generik-${f.number}`, name: `Pemain ${f.number}`, number: f.number, foot: "kanan", attrs: { ...AVERAGE_ATTRS } }));

export interface MatchOptions {
  tactics?: Partial<Record<TeamId, Tactics>>;
  /** 5 pemain per tim, urut sesuai slot FORMATION: kiper, bek kiri, bek kanan, gelandang, penyerang. */
  lineups?: Partial<Record<TeamId, PlayerInput[]>>;
  /** Lama pertandingan dalam detik simulasi (bawaan MATCH_DURATION). */
  duration?: number;
  /** Tim yang memakai otak hasil reinforcement learning. */
  neural?: Partial<Record<TeamId, NeuralBrain>>;
}

function makePlayer(team: TeamId, slot: (typeof FORMATION)[number], input: PlayerInput): Player {
  return {
    id: `${team}-${input.number}`,
    team,
    role: slot.role,
    number: input.number,
    name: input.name,
    foot: input.foot,
    attrs: { ...input.attrs },
    lastKick: null,
    base: slot.base,
    pos: v(0, 0),
    vel: v(0, 0),
    facing: 0,
    cooldown: 0,
    thinkTimer: 0,
    stamina: 1,
  };
}

export function createMatch(seed = 1, options: MatchOptions | Partial<Record<TeamId, Tactics>> = {}): MatchState {
  // Kompatibel dengan pemanggilan lama: createMatch(seed, { home: taktik, away: taktik }).
  const opts: MatchOptions = ("home" in options || "away" in options) ? { tactics: options as Partial<Record<TeamId, Tactics>> } : (options as MatchOptions);
  const players: Player[] = [];
  for (const team of ["home", "away"] as TeamId[]) {
    const lineup = opts.lineups?.[team] ?? genericLineup();
    FORMATION.forEach((slot, i) => players.push(makePlayer(team, slot, lineup[i] ?? genericLineup()[i])));
  }
  const tactics = opts.tactics;
  const state: MatchState = {
    t: 0,
    duration: opts.duration ?? MATCH_DURATION,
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
    neural: opts.neural ?? {},
    neuralActions: [],
    neuralTick: 0,
  };
  resetKickoff(state);
  return state;
}

function log(s: MatchState, type: MatchEventType, team: TeamId, player: string, other?: string) {
  s.events.push({ t: s.t, type, team, player, other });
}

/** Semua pemain kembali ke separuh lapangan sendiri, bola di tengah untuk tim yang kickoff. */
function resetKickoff(s: MatchState) {
  s.neuralTick = 0;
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

/**
 * Perubahan kecepatan dalam satu langkah, dengan batas seperti manusia: searah lari dibatasi
 * percepatan (maju) atau pengereman (mundur), dan ke samping dibatasi cengkeraman berbelok.
 * Akibatnya berbalik arah harus mengerem dulu, dan belokan pada kecepatan tinggi melengkung.
 */
function steer(vel: Vec, desired: Vec): Vec {
  const dv = sub(desired, vel);
  const speed = len(vel);
  // Berjalan pelan: bebas memutar badan. (Tanpa ini, batas belok dan dorongan jaga jarak antar-rekan
  // saling mengoreksi bolak-balik dan pemain bergoyang zig-zag setiap langkah.)
  if (speed < FREE_TURN_SPEED) return limit(dv, PLAYER_ACCEL * DT);
  const u = scale(vel, 1 / speed);
  const along = dv.x * u.x + dv.y * u.y;
  const side = sub(dv, scale(u, along));
  return add(scale(u, clamp(along, -PLAYER_DECEL * DT, PLAYER_ACCEL * DT)), limit(side, PLAYER_TURN * DT));
}

function movePlayer(p: Player, target: Vec, requestedSpeed: number, s: MatchState) {
  // Pemain cepat berlari lebih kencang; pemain lelah tidak bisa berlari secepat biasanya.
  const maxSpeed = requestedSpeed * paceFactor(p.attrs) * (TIRED_SPEED_FACTOR + (1 - TIRED_SPEED_FACTOR) * p.stamina);
  const toTarget = sub(target, p.pos);
  const d = len(toTarget);
  // Sudah sampai: berdiri menunggu sampai tujuannya bergeser cukup jauh. Kiper tidak: geseran kecil
  // mengikuti bola adalah pekerjaannya (otak RL langsung menembak ke pojok saat kiper dibiarkan diam).
  p.holding = p.role !== "GK" && (p.holding ? d < RESUME_RADIUS : d < STOP_RADIUS);
  // Mengerem tepat waktu agar berhenti di tujuan (jarak pengereman v²/2a).
  // Kiper harus tepat di titiknya (geseran kecil menentukan sudut tembak): melambat bertahap sampai tepat sampai.
  const speed =
    p.role === "GK"
      ? (d < 1.5 ? maxSpeed * (d / 1.5) : maxSpeed)
      : p.holding
        ? 0
        : Math.min(maxSpeed, Math.sqrt(2 * PLAYER_DECEL * 0.8 * Math.max(0, d - STOP_RADIUS * 0.5)));
  let desired = scale(norm(toTarget), speed);

  // Jaga jarak dengan rekan setim agar tidak bergerombol.
  for (const o of s.players) {
    if (o === p || o.team !== p.team) continue;
    const gap = dist(o.pos, p.pos);
    if (gap < 1.8 && gap > 1e-6) desired = add(desired, scale(norm(sub(p.pos, o.pos)), (1.8 - gap) * 3));
  }

  // Kiper bergerak dengan langkah geser dan lompatan: tetap lincah ke segala arah.
  const change = p.role === "GK" ? limit(sub(desired, p.vel), GK_ACCEL * DT) : steer(p.vel, desired);
  p.vel = limit(add(p.vel, change), maxSpeed);
  p.pos = add(p.pos, scale(p.vel, DT));
  p.pos.x = clamp(p.pos.x, -HALF_LENGTH + PLAYER_RADIUS, HALF_LENGTH - PLAYER_RADIUS);
  p.pos.y = clamp(p.pos.y, -HALF_WIDTH + PLAYER_RADIUS, HALF_WIDTH - PLAYER_RADIUS);
  const speedNow = len(p.vel);
  if (speedNow > 0.3) p.facing = Math.atan2(p.vel.y, p.vel.x);

  // Stamina: sprint menguras, jogging memulihkan. Kiper tidak terpengaruh.
  if (p.role !== "GK") {
    const pace = DT * (FATIGUE_DURATION / s.duration);
    if (speedNow > SPRINT_THRESHOLD) p.stamina -= (speedNow - SPRINT_THRESHOLD) * STAMINA_DRAIN * staminaDrainFactor(p.attrs) * pace;
    else if (speedNow < SPRINT_THRESHOLD * 0.7) p.stamina += STAMINA_RECOVERY * pace;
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

/**
 * Kaki mana yang menendang? Lurus ke depan = kaki terkuat. Bola diarahkan jauh ke sisi
 * kanan badan = kaki kanan, ke sisi kiri = kaki kiri (seperti pemain sungguhan).
 * Catatan arah: di 3D, sumbu y simulasi menjadi sumbu z, sehingga sudut positif = sisi kanan pemain.
 */
export function chooseFoot(p: Player, dir: Vec): Foot {
  let diff = Math.atan2(dir.y, dir.x) - p.facing;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  // Hanya bola yang jelas ke sisi kaki lemah (> ~50°) ditendang dengan kaki lemah.
  if (Math.abs(diff) < 0.9) return p.foot;
  return diff > 0 ? "kanan" : "kiri";
}

/** Umpan yang cocok melawan gaya lawan membuat sebagian lawan terlewati sesaat. */
function wrongFoot(s: MatchState, p: Player) {
  const above = (x: number) => Math.max(0, x - 0.5) * 2;
  const mine = s.tactics[p.team].directness;
  const rival = s.tactics[p.team === "home" ? "away" : "home"];
  const pressers = above(1 - mine) * above(rival.pressing) * WRONGFOOT_TIME;
  const backs = above(mine) * above(rival.defensiveLine) * BEHIND_TIME;
  for (const o of s.players) {
    if (o.team === p.team || o.role === "GK") continue;
    if (dist(o.pos, p.pos) < 4) o.cooldown = Math.max(o.cooldown, pressers);
    if (o.role === "DEF") o.cooldown = Math.max(o.cooldown, backs);
  }
}

function kick(s: MatchState, p: Player, intent: KickIntent) {
  p.lastKick = { t: s.t, foot: chooseFoot(p, intent.dir), power: intent.kind === "shot" ? 1 : Math.min(1, intent.speed / 17) };
  // Pemain berputar menghadap arah tendangan.
  p.facing = Math.atan2(intent.dir.y, intent.dir.x);
  s.ball.owner = null;
  s.ball.lastTouch = p.id;
  s.ball.vel = scale(intent.dir, intent.speed);
  // Bola mulai sedikit di depan kaki agar tidak langsung "menempel" lagi.
  s.ball.pos = add(p.pos, scale(intent.dir, PLAYER_RADIUS + BALL_RADIUS + 0.15));
  s.ball.height = intent.kind === "shot" ? 0.5 : intent.speed > 14 ? 0.9 : 0.1;
  p.cooldown = intent.kind === "shot" ? SHOT_COOLDOWN : KICK_COOLDOWN;
  if (intent.kind === "shot") {
    s.stats[p.team].shots++;
    log(s, "shot", p.team, p.id);
  } else {
    s.stats[p.team].passes++;
    wrongFoot(s, p);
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
      const [reach, rate] = o.role === "GK" ? [CONTROL_RADIUS + KEEPER_REACH + keeperReachBonus(o.attrs), KEEPER_STEAL_RATE] : [CONTROL_RADIUS, STEAL_RATE];
      if (dist(o.pos, ball.pos) < reach && random(s) < rate * DT) {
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
    const reach = p.role === "GK" ? CONTROL_RADIUS + KEEPER_REACH + keeperReachBonus(p.attrs) : CONTROL_RADIUS;
    const d = dist(p.pos, ball.pos);
    if (d > reach) continue;
    if (speed > MAX_CONTROL_SPEED) {
      // Bola terlalu kencang: pemain biasa jarang bisa mengontrol, kiper kadang gagal menangkap.
      const catchChance = p.role === "GK" ? KEEPER_CATCH + keeperCatchBonus(p.attrs) : 0.12;
      if (random(s) > catchChance) {
        // Gagal: bola memantul dari badan, sedikit berbelok dan melambat.
        if (p.role === "GK") {
          p.cooldown = 0.3;
          ball.vel = scale({ x: ball.vel.x * 0.6, y: ball.vel.y + (random(s) - 0.5) * 8 }, 0.7);
          ball.lastTouch = p.id;
        } else if (d < BLOCK_RADIUS && ball.lastTouch && s.players.find((o) => o.id === ball.lastTouch)?.team !== p.team) {
          // Membentur badan lawan: bola mati langkah dan memantul pelan.
          p.cooldown = 0.3;
          ball.vel = { x: ball.vel.x * 0.25, y: ball.vel.y * 0.25 + (random(s) - 0.5) * 6 };
          ball.lastTouch = p.id;
          return;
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
  // Sentuhan pertama pemain lapangan: bola kencang bisa terpantul terlalu jauh dan sesaat jadi bola bebas.
  if (best.role !== "GK" && speed > FIRST_TOUCH_EASY) {
    const chance = Math.min(1, (speed - FIRST_TOUCH_EASY) / (MAX_CONTROL_SPEED - FIRST_TOUCH_EASY)) * FIRST_TOUCH_MISS * firstTouchFactor(best.attrs);
    if (random(s) < chance) {
      ball.vel = { x: ball.vel.x * 0.3 + (random(s) - 0.5) * 3, y: ball.vel.y * 0.3 + (random(s) - 0.5) * 3 };
      ball.lastTouch = best.id;
      ball.height = 0;
      best.cooldown = FIRST_TOUCH_RECOVER;
      return;
    }
  }
  ball.owner = best.id;
  ball.lastTouch = best.id;
  ball.height = 0;
  best.thinkTimer = 0.2 + random(s) * 0.2;
}

/** Penembak terakhir tim ini, jika bola belum dioper atau direbut sejak tembakannya (maks. 2 detik). */
function recentShooter(s: MatchState, team: TeamId): string | undefined {
  for (let i = s.events.length - 1; i >= 0; i--) {
    const e = s.events[i];
    if (s.t - e.t > 2 || e.type === "pass" || e.type === "steal") return undefined;
    if (e.type === "shot") return e.team === team ? e.player : undefined;
  }
  return undefined;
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
    if (touch && touch.team !== scorer) {
      // Tembakan yang membentur lawan tetap milik penembak; selain itu barulah gol bunuh diri.
      const shooter = recentShooter(s, scorer);
      log(s, "goal", scorer, shooter ?? touch.id, shooter ? undefined : "own-goal");
    } else log(s, "goal", scorer, touch?.id ?? "");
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
  if (s.t >= s.duration) {
    s.phase = "fulltime";
    return;
  }

  // Otak RL: semua pemainnya melihat keadaan yang sama, lalu memutuskan serentak.
  const deciding = (s.neural.home || s.neural.away) && s.neuralTick++ % FRAME_SKIP === 0;
  if (deciding) {
    s.neuralActions = s.players.map((p, i) => {
      const brain = p.role === "GK" ? undefined : s.neural[p.team];
      return brain && decide(s, i, brain);
    });
  }

  for (const p of s.players) {
    p.cooldown = Math.max(0, p.cooldown - DT);
    p.thinkTimer = Math.max(0, p.thinkTimer - DT);
  }

  // Keputusan & gerakan setiap pemain.
  for (const [i, p] of s.players.entries()) {
    const action = s.neuralActions[i];
    if (action && s.neural[p.team]) {
      const intent = deciding && s.ball.owner === p.id && p.thinkTimer <= 0 ? neuralKick(s, i, action.kick) : null;
      if (intent) kick(s, p, intent);
      const move = neuralMove(s, p, action.move);
      movePlayer(p, move.target, move.speed, s);
      continue;
    }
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

/**
 * Ganti pemain: pemain cadangan masuk menggantikan `outId` di slot (posisi formasi) yang sama,
 * masuk dari garis tengah dengan stamina penuh. Mengembalikan false jika tidak bisa.
 */
export function substitute(s: MatchState, outId: string, incoming: PlayerInput): boolean {
  const idx = s.players.findIndex((p) => p.id === outId);
  if (idx === -1 || s.phase === "fulltime") return false;
  const out = s.players[idx];
  const newId = `${out.team}-${incoming.number}`;
  if (s.players.some((p) => p.id === newId)) return false;

  const slot = FORMATION.find((f) => f.base === out.base) ?? FORMATION[idx % FORMATION.length];
  const player = makePlayer(out.team, slot, incoming);
  player.pos = v(0, Math.sign(out.pos.y || 1) * (HALF_WIDTH - PLAYER_RADIUS));
  player.cooldown = 0.5;
  s.players[idx] = player;

  if (s.ball.owner === out.id) s.ball.owner = null;
  if (s.ball.lastTouch === out.id) s.ball.lastTouch = null;
  log(s, "sub", out.team, player.id, out.id);
  return true;
}

/** Jalankan pertandingan sampai selesai tanpa tampilan (untuk pengujian & statistik). */
export function simulateFull(seed: number, options?: MatchOptions | Partial<Record<TeamId, Tactics>>): MatchState {
  const s = createMatch(seed, options);
  while (s.phase !== "fulltime") step(s);
  return s;
}

export { attackDir };
