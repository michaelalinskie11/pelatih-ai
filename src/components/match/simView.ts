import { DT, FIRST_TOUCH_RECOVER, GOAL_HALF, HALF_LENGTH, HALF_WIDTH } from "@/sim/constants";
import { createMatch, type MatchOptions, step, substitute } from "@/sim/match";
import type {
  Foot,
  MatchEvent,
  MatchState,
  PlayerInput,
  Tactics,
  TeamId,
  Vec,
} from "@/sim/types";
import { type Lane, laneOf } from "@/coach/timeout";
import { type PenaltyMsg, PenaltyStage, type StageRole } from "./penaltyStage";
import { CEREMONY, ceremonyPose, type Pose } from "./ceremony";
import {
  AFTER_GOAL,
  type KeeperSave,
  ReplayRecorder,
  type ReplayShot,
} from "./replay";

/** "wipe" = transisi sesaat sebelum tayangan ulang dimulai. */
export type ReplayState = "off" | "wipe" | "on";
const WIPE_LEAD = 0.35;
/** Setelah gol, pemain melambat dengan konstanta waktu ini (detik), tidak langsung membeku. */
const COAST = 0.35;

/** Kiper mulai bergerak sekian detik sebelum bola sampai di hadapannya. */
const SAVE_LEAD = 0.34;
/** Lama satu aksi penyelamatan sampai kiper berdiri lagi. */
export const SAVE_TIME = 1.35;
const NO_SAVE: KeeperSave = { since: Infinity, x: 0, y: 0, h: 0 };
/** Lama sisa dorongan bola dilebur setelah dioper atau ditembak (detik). */
const RELEASE_BLEND = 0.15;
/** Tenaga "tendangan" untuk sentuhan menggiring (Footballer memakai gerak kecil di bawah 0,2). */
export const DRIBBLE_TOUCH = 0.1;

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
  /**
   * Menggiring bola (hanya tampilan): simulasi menempelkan bola di depan kaki pemain, jadi di layar
   * bola didorong sedikit ke depan lalu dikejar, dengan sentuhan kaki kiri dan kanan bergantian.
   */
  private dribble = {
    owner: null as string | null,
    dist: 0,
    touches: 0,
    touchAt: -9,
    foot: "kanan" as Foot,
    offset: { x: 0, y: 0 },
    release: { x: 0, y: 0 },
    releasedAt: -9,
    lastTouch: null as string | null,
    heavy: { player: "", at: -9 },
  };

  /** Jumlah langkah simulasi yang sudah dijalankan (dipakai derby online). */
  tick = 0;
  /**
   * Derby online: batas langkah, perintah terjadwal sebelum tiap langkah, dan pemeriksaan
   * sesudahnya. Tanpa ini laga berjalan seperti biasa.
   */
  lock: {
    limit(): number;
    pace(): number;
    before(tick: number): void;
    after(tick: number): void;
  } | null = null;

  constructor(
    seed: number,
    options?: MatchOptions | Partial<Record<TeamId, Tactics>>,
  ) {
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
  // ---------------- Upacara masuk lapangan ----------------
  /** Detik upacara yang sudah berjalan, atau null jika tidak ada / sudah selesai. */
  ceremony: number | null = null;
  private kickoffAt: Vec[] = [];
  startCeremony() {
    this.ceremony = 0;
    this.kickoffAt = this.state.players.map((p) => ({ ...p.pos }));
  }
  skipCeremony() {
    if (this.ceremony !== null) this.ceremony = CEREMONY.end;
  }
  private poseOf(i: number): Pose {
    const p = this.state.players[i];
    const mates = this.state.players.filter((q) => q.team === p.team);
    return ceremonyPose(
      this.ceremony ?? CEREMONY.end,
      p.team === "home",
      mates.indexOf(p),
      this.kickoffAt[i] ?? p.pos,
    );
  }

  // ---------------- Catatan untuk time-out ----------------
  /** Posisi setiap tembakan. */
  shots: { team: TeamId; x: number; y: number }[] = [];
  /** Detik lawan membawa bola di separuh lapangan tim ini, per jalur. */
  danger: Record<TeamId, Record<Lane, number>> = {
    home: { kiri: 0, tengah: 0, kanan: 0 },
    away: { kiri: 0, tengah: 0, kanan: 0 },
  };
  /** Time-out yang masih boleh diminta (aturan futsal: satu per babak; di sini satu per laga). */
  timeoutsLeft: Record<TeamId, number> = { home: 1, away: 1 };
  /** Detik sejak time-out dimulai, atau null. Selama time-out laga membeku. */
  timeout: number | null = null;
  callTimeout(team: TeamId): boolean {
    if (
      this.timeout !== null ||
      this.ceremony !== null ||
      this.playing ||
      this.timeoutsLeft[team] < 1 ||
      this.state.phase !== "play"
    )
      return false;
    this.timeoutsLeft[team]--;
    this.timeout = 0;
    return true;
  }
  endTimeout() {
    this.timeout = null;
  }
  private noted = 0;
  private note() {
    const s = this.state;
    const fresh = s.events.slice(this.noted);
    this.noted = s.events.length;
    for (const e of fresh)
      if (e.type === "shot")
        this.shots.push({ team: e.team, x: s.ball.pos.x, y: s.ball.pos.y });
    const owner = s.ball.owner && s.players.find((p) => p.id === s.ball.owner);
    if (!owner || s.phase !== "play") return;
    // Separuh lapangan tuan rumah ada di x < 0. Jalur dari sudut pandang tim yang bertahan.
    const defending: TeamId = owner.team === "home" ? "away" : "home";
    if ((defending === "home") === s.ball.pos.x < 0)
      this.danger[defending][
        laneOf(defending === "home" ? s.ball.pos.y : -s.ball.pos.y)
      ] += DT;
  }

  // ---------------- Adu penalti (setelah laga seri) ----------------
  stage: PenaltyStage | null = null;
  /** Mulai adu penalti. Derby online: `me` tim di layar ini, `role` tuan rumah/tamu, `send` ke lawan. */
  startShootout(derby?: { me: TeamId; role: StageRole; send: (m: PenaltyMsg) => void }) {
    if (
      this.state.phase === "fulltime" &&
      !this.stage &&
      this.state.stats.home.goals === this.state.stats.away.goals
    )
      this.stage = derby ? new PenaltyStage(this.state, Math.random, derby.me, derby.role, derby.send) : new PenaltyStage(this.state);
    return !!this.stage;
  }
  endShootout() {
    this.stage = null;
  }

  advance(realDt: number, speed: number): MatchEvent[] {
    const dt = Math.min(realDt, 0.1);
    this.timeScale = speed > 0 ? 1 : 0;
    if (this.stage) {
      this.stage.advance(speed > 0 ? dt : 0);
      this.timeScale = speed > 0 ? 1 : 0;
      return [];
    }
    if (this.timeout !== null) {
      // Perintah "time-out selesai" juga datang lewat jadwal, pada langkah yang sama.
      this.lock?.before(this.tick);
      if (this.timeout === null) return [];
      this.timeout += dt;
      this.timeScale = 0;
      return [];
    }
    if (this.ceremony !== null) {
      // Laga belum dimulai selama upacara: simulasi tidak maju sedikit pun.
      this.ceremony += dt * (speed > 0 ? 1 : 0);
      if (this.ceremony >= CEREMONY.end) this.ceremony = null;
      return [];
    }
    if (this.playing) {
      // Tayangan ulang: simulasi diam, hanya rekaman yang berjalan.
      if (speed > 0) {
        this.timeScale = this.recorder.rate;
        if (!this.recorder.advance(dt)) this.endReplay();
      }
      return [];
    }
    this.acc += dt * speed * (this.lock?.pace() ?? 1);
    let steps = 0;
    while (this.acc >= DT && steps < 40) {
      // Tepat sebelum sepak mula ulang, putar rekaman gol terlebih dahulu.
      if (
        this.state.phase === "goal" &&
        this.state.phaseTimer <= DT &&
        this.recorder.hasFrames &&
        !this.skipped
      ) {
        this.recorder.start();
        this.playing = true;
        this.acc = 0;
        return this.takeEvents();
      }
      if (this.lock) {
        this.lock.before(this.tick);
        // Perintah time-out baru saja berlaku: laga membeku sebelum langkah ini.
        if (this.timeout !== null) {
          this.acc = 0;
          return this.takeEvents();
        }
        // Tamu derby tidak boleh mendahului detak tuan rumah: tunggu di sini.
        if (this.tick >= this.lock.limit()) {
          this.acc = Math.min(this.acc, DT);
          break;
        }
      }
      this.stepOnce();
      this.note();
      this.tick++;
      this.lock?.after(this.tick);
      this.acc -= DT;
      steps++;
    }
    this.alpha = Math.min(1, this.acc / DT);
    return this.takeEvents();
  }

  // ---------------- Aksi kiper (hanya tampilan; hasilnya tetap ditentukan simulasi) ----------------
  private saves = new Map<
    string,
    { at: number; x: number; y: number; h: number }
  >();
  private held = 0;
  /** Kapan bola terakhir ditepis, untuk pantulan ke atas. */
  private poppedAt = -99;
  /** Tepisan terakhir (bola kena tangan tetapi lepas), untuk suara dan komentator. */
  parry: { t: number; player: string; team: TeamId } | null = null;

  private watchKeepers(touchBefore: string | null) {
    const s = this.state;
    const ball = s.ball;
    for (const p of s.players) {
      if (p.role !== "GK") continue;
      const goalX = p.team === "home" ? -HALF_LENGTH : HALF_LENGTH;
      const last = this.saves.get(p.id);
      const busy = last && this.clock - last.at < SAVE_TIME;
      // Bola kencang menuju gawangnya: perkirakan di mana bola melintas di depan kiper.
      if (
        !busy &&
        !ball.owner &&
        ball.vel.x * goalX > 0 &&
        Math.hypot(ball.vel.x, ball.vel.y) > 9
      ) {
        const eta = (p.pos.x - ball.pos.x) / ball.vel.x;
        const y = ball.pos.y + ball.vel.y * eta;
        if (
          eta > 0 &&
          eta < SAVE_LEAD &&
          Math.abs(
            ball.pos.y + (ball.vel.y * (goalX - ball.pos.x)) / ball.vel.x,
          ) <
            GOAL_HALF + 0.9
        ) {
          this.saves.set(p.id, {
            at: this.clock,
            x: p.pos.x,
            y,
            h: 0.35 + Math.abs(Math.sin(s.t * 91.7)) * 0.95,
          });
        }
      }
      if (
        !ball.owner &&
        ball.lastTouch === p.id &&
        touchBefore !== p.id &&
        s.phase === "play"
      ) {
        this.parry = { t: s.t, player: p.id, team: p.team };
        this.poppedAt = this.clock;
      }
    }
    const owner = ball.owner && s.players.find((p) => p.id === ball.owner);
    this.held +=
      ((owner && owner.role === "GK" ? 1 : 0) - this.held) *
      Math.min(1, DT * 14);
  }

  saveOf(i: number): KeeperSave {
    if (this.stage) return this.stage.saveOf(i);
    if (this.playing) return this.recorder.saveOf(i);
    const s = this.saves.get(this.state.players[i].id);
    const since = s ? this.clock - s.at : Infinity;
    return s && since < SAVE_TIME ? { since, x: s.x, y: s.y, h: s.h } : NO_SAVE;
  }
  /** Apakah kiper ke-i ini yang sedang (atau baru saja) memegang bola. */
  holds(i: number): boolean {
    const p = this.playerPos(i);
    const b = this.ballPos();
    return Math.hypot(p.x - b.x, p.y - b.y) < 1.4;
  }
  /** Arah hadap kiper: selama menyelamatkan gawang ia tetap menghadap lapangan. */
  keeperFacing(i: number): number {
    if (this.stage) return this.stage.pose(i).facing;
    if (this.ceremony !== null) return this.poseOf(i).facing;
    return this.saveOf(i).since < 1.2
      ? this.playerPos(i).x > 0
        ? Math.PI
        : 0
      : this.playerFacing(i);
  }
  /** Tempat bola saat dipegang kiper: di ujung tangannya selama terbang, lalu di depan dada. */
  holdPoint(): { x: number; y: number; h: number } | null {
    const i = this.state.players.findIndex(
      (p, k) => p.role === "GK" && this.holds(k),
    );
    if (i < 0) return null;
    const p = this.playerPos(i);
    const f = this.keeperFacing(i);
    const chest = {
      x: p.x + Math.cos(f) * 0.4,
      y: p.y + Math.sin(f) * 0.4,
      h: 1.02,
    };
    const s = this.saveOf(i);
    if (s.since === Infinity) return chest;
    const k = Math.max(0, Math.min(1, (s.since - 0.7) / 0.45));
    return {
      x: s.x + (chest.x - s.x) * k,
      y: s.y + (chest.y - s.y) * k,
      h: s.h + (chest.h - s.h) * k,
    };
  }
  /** 0..1: seberapa erat bola didekap kiper. */
  ballHeld(): number {
    if (this.stage) return 0;
    return this.playing ? this.recorder.ballHeld() : this.held;
  }

  private stepOnce() {
    const before = this.state.phase;
    const touchBefore = this.state.ball.lastTouch;
    this.snapshot();
    step(this.state);
    this.clock += DT;
    this.watchKeepers(touchBefore);
    this.trackDribble();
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
    return s.phase === "goal" &&
      s.phaseTimer < WIPE_LEAD &&
      this.recorder.hasFrames &&
      !this.skipped
      ? "wipe"
      : "off";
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
    if (this.stage) return this.stage.pose(i).pos;
    if (this.ceremony !== null) return this.poseOf(i).pos;
    if (this.playing) return this.recorder.playerPos(i);
    const p = this.state.players[i];
    if (this.state.phase !== "goal") return this.lerpAt(i * 2, p.pos);
    // Jeda gol: simulasi membekukan pemain, jadi tampilannya dibuat melambat sampai berhenti.
    const slide = COAST * (1 - Math.exp(-this.goalElapsed / COAST));
    const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));
    return {
      x: clamp(
        p.pos.x + p.vel.x * slide,
        Math.max(HALF_LENGTH - 0.4, Math.abs(p.pos.x)),
      ),
      y: clamp(
        p.pos.y + p.vel.y * slide,
        Math.max(HALF_WIDTH - 0.4, Math.abs(p.pos.y)),
      ),
    };
  }
  playerSpeed(i: number): number {
    if (this.stage) return this.stage.pose(i).speed;
    if (this.ceremony !== null) return this.poseOf(i).speed;
    if (this.playing) return this.recorder.playerSpeed(i);
    if (this.state.phase === "fulltime") return 0;
    const p = this.state.players[i];
    let speed = Math.hypot(p.vel.x, p.vel.y);
    // Pemain yang terdorong saat berdempetan berpindah tanpa kecepatan lari. Pakai perpindahan nyatanya
    // agar kakinya ikut melangkah, bukan meluncur (lompatan besar seperti sepak mula ulang diabaikan).
    const moved = Math.hypot(p.pos.x - this.prev[i * 2], p.pos.y - this.prev[i * 2 + 1]) / DT;
    if (moved < 9) speed = Math.max(speed, moved);
    return this.state.phase === "goal"
      ? speed * Math.exp(-this.goalElapsed / COAST)
      : speed;
  }
  playerFacing(i: number): number {
    if (this.stage) return this.stage.pose(i).facing;
    if (this.ceremony !== null) return this.poseOf(i).facing;
    return this.playing
      ? this.recorder.playerFacing(i)
      : this.state.players[i].facing;
  }
  ballPos(): Vec {
    if (this.stage) return this.stage.ball().pos;
    if (this.playing) return this.recorder.ballPos();
    const p = this.lerpAt(this.state.players.length * 2, this.state.ball.pos);
    const d = this.dribble;
    if (this.state.ball.owner)
      return { x: p.x + d.offset.x, y: p.y + d.offset.y };
    // Baru saja dioper atau ditembak: sisa dorongan dilebur supaya bola tidak melompat.
    const k = (this.clock - d.releasedAt) / RELEASE_BLEND;
    if (k >= 0 && k < 1)
      return { x: p.x + d.release.x * (1 - k), y: p.y + d.release.y * (1 - k) };
    return p;
  }

  private trackDribble() {
    const d = this.dribble;
    const ball = this.state.ball;
    // Sentuhan pertama yang terlalu keras: bola memantul dari kaki dan bebas. Tampilkan gerak kakinya.
    if (!ball.owner && ball.lastTouch && ball.lastTouch !== d.lastTouch) {
      const p = this.state.players.find((x) => x.id === ball.lastTouch);
      if (p && p.role !== "GK" && p.cooldown >= FIRST_TOUCH_RECOVER - 2 * DT) d.heavy = { player: p.id, at: this.clock };
    }
    d.lastTouch = ball.lastTouch;
    if (ball.owner !== d.owner) {
      if (d.owner && !ball.owner) {
        d.release = { ...d.offset };
        d.releasedAt = this.clock;
      }
      d.owner = ball.owner;
      d.dist = 0;
      d.touches = 0;
      d.offset = { x: 0, y: 0 };
      // Sentuhan pertama saat menerima bola sambil bergerak.
      d.touchAt = this.clock;
    }
    const owner = ball.owner
      ? this.state.players.find((p) => p.id === ball.owner)
      : null;
    if (!owner || owner.role === "GK" || this.state.phase !== "play") {
      d.offset = { x: 0, y: 0 };
      return;
    }
    const speed = Math.hypot(owner.vel.x, owner.vel.y);
    // Makin kencang berlari, makin jauh bola didorong dan makin panjang jarak antar-sentuhan.
    const cycle = 1.4 + speed * 0.35;
    const push = Math.max(0, Math.min(0.55, (speed - 0.8) * 0.16));
    d.dist += speed * DT;
    const n = Math.floor(d.dist / cycle);
    if (n > d.touches && push > 0.05) {
      d.touches = n;
      d.touchAt = this.clock;
      d.foot = d.foot === "kanan" ? "kiri" : "kanan";
    }
    const f = (d.dist % cycle) / cycle;
    // Didorong cepat (15% siklus), lalu pelan-pelan dikejar kembali oleh pemain.
    const ahead =
      f < 0.15
        ? push * Math.sin((f / 0.15) * (Math.PI / 2))
        : push * (1 - (f - 0.15) / 0.85);
    const side = (d.foot === "kanan" ? 0.07 : -0.07) * Math.min(1, push * 3);
    const c = Math.cos(owner.facing);
    const s = Math.sin(owner.facing);
    d.offset = { x: c * ahead - s * side, y: s * ahead + c * side };
  }
  ballHeight(): number {
    if (this.stage) return this.stage.ball().height;
    if (this.playing) return this.recorder.ballHeight();
    // Bola yang ditepis terpental ke atas sebentar.
    const pop = (this.clock - this.poppedAt) / 0.7;
    // Sentuhan pertama yang terlalu keras: bola melompat rendah dari kaki (sekitar 30 cm).
    const bump = (this.clock - this.dribble.heavy.at) / 0.45;
    return Math.max(
      this.state.ball.height,
      pop >= 0 && pop < 1 ? Math.sin(pop * Math.PI) * 0.85 : 0,
      bump >= 0 && bump < 1 ? Math.sin(bump * Math.PI) * 0.45 : 0,
    );
  }
  ballVel(): Vec {
    return this.playing ? this.recorder.ballVel() : this.state.ball.vel;
  }

  /** Info tendangan terakhir pemain ke-i, untuk animasi kaki kiri/kanan. */
  kickOf(i: number): { since: number; foot: Foot; power: number } {
    if (this.stage) return this.stage.kickOf(i);
    if (this.playing) return this.recorder.kickOf(i);
    const p = this.state.players[i];
    const k = p.lastKick;
    const kick = k
      ? {
          since: this.state.t - k.t + this.goalElapsed,
          foot: k.foot,
          power: k.power,
        }
      : { since: Infinity, foot: "kanan" as Foot, power: 0 };
    // Sentuhan saat menggiring memakai gerak tendangan kecil (tenaga rendah).
    const d = this.dribble;
    const heavy = this.clock - d.heavy.at;
    if (d.heavy.player === p.id && heavy < kick.since) return { since: heavy, foot: p.foot, power: DRIBBLE_TOUCH };
    const touch = this.clock - d.touchAt;
    if (
      d.owner === p.id &&
      touch < kick.since &&
      this.state.ball.owner === p.id
    )
      return { since: touch, foot: d.foot, power: DRIBBLE_TOUCH };
    return kick;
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

  /**
   * Derby online: ganti seluruh kondisi laga dengan salinan dari tuan rumah (jika kedua
   * simulasi sempat berbeda). Otak RL dan tayangan ulang yang sedang berjalan tidak ikut.
   */
  load(packed: string, tick: number) {
    const next = JSON.parse(packed) as MatchState;
    Object.assign(this.state, next, { neural: this.state.neural });
    this.tick = tick;
    this.eventCursor = Math.min(this.eventCursor, this.state.events.length);
    this.noted = Math.min(this.noted, this.state.events.length);
    this.recorder.clear();
    this.playing = false;
    this.snapshot();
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
    const outfield = this.state.players.filter(
      (p) => p.team === team && p.role !== "GK",
    );
    return outfield.reduce((sum, p) => sum + p.stamina, 0) / outfield.length;
  }

  /** Seluruh tim pencetak gol merayakan selama jeda setelah gol; lawannya tertunduk. */
  celebrating(playerId: string): boolean {
    if (this.stage) return this.stage.celebrating(playerId);
    return (
      !this.playing &&
      this.state.phase === "goal" &&
      this.goalElapsed > 0.45 &&
      this.state.players.find((p) => p.id === playerId)?.team === this.lastTeam
    );
  }
}
