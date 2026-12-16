// Derby online: dua browser menjalankan simulasi yang sama persis (deterministik, satu benih).
// Yang dikirim hanya perintah pelatih beserta langkah simulasi tempat perintah itu berlaku.
//
// Tuan rumah adalah penentu waktu. Ia memberi tahu sampai langkah berapa tamu boleh maju
// ("detak"), dan setiap perintah (miliknya maupun permintaan tamu) dijadwalkan pada langkah
// tuan rumah saat itu. Karena tamu tidak pernah mendahului detak terakhir dan pesan tiba
// berurutan, tamu selalu sudah menerima perintah sebelum mencapai langkahnya.

import type { MatchSetup } from "@/game/setup";
import type { PenaltyMsg } from "@/components/match/penaltyStage";
import type { MatchState, Tactics, TeamId } from "@/sim/types";

export type Command =
  | { op: "taktik"; team: TeamId; tactics: Tactics }
  | { op: "ganti"; team: TeamId; out: string; in: string; stamina: number }
  | { op: "timeout"; team: TeamId }
  | { op: "timeout-selesai" };

export type Scheduled = Command & { at: number; seq: number };

export type Wire =
  | { k: "setup"; setup: MatchSetup; seed: number }
  | { k: "siap" }
  | { k: "detak"; tick: number }
  | { k: "cmd"; c: Scheduled }
  | { k: "minta"; c: Command }
  | { k: "hash"; tick: number; h: number }
  | { k: "salin-minta" }
  | { k: "salin"; tick: number; state: string }
  | { k: "teriak"; word: string }
  | { k: "penalti"; m: PenaltyMsg }
  | { k: "keluar" };

export type Role = "host" | "guest";

/** Sidik jari kondisi laga: posisi (dibulatkan ke milimeter), stamina, bola, skor, dan RNG. */
export function stateHash(s: MatchState): number {
  let h = 2166136261;
  const add = (v: number) => {
    h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619);
  };
  for (const p of s.players) {
    add(p.pos.x);
    add(p.pos.y);
    add(p.stamina);
  }
  add(s.ball.pos.x);
  add(s.ball.pos.y);
  add(s.rng);
  add(s.stats.home.goals);
  add(s.stats.away.goals);
  return h >>> 0;
}

/** Salinan kondisi laga untuk dikirim (otak RL tidak ikut: derby selalu memakai otak aturan). */
export const packState = (s: MatchState) =>
  JSON.stringify({ ...s, neural: {}, neuralActions: [] });

/** Seberapa sering tuan rumah mengirim detak dan sidik jari (dalam langkah simulasi). */
const BEAT_EVERY = 3;
const HASH_EVERY = 90;
/** Tamu yang tertinggal lebih dari ini (langkah) berjalan sedikit lebih cepat untuk menyusul. */
const BEHIND = 24;

export class Lockstep {
  /** Jumlah langkah simulasi yang sudah dijalankan. */
  tick = 0;
  /** Tamu: langkah terjauh yang boleh dicapai. */
  private cap = 0;
  private queue: Scheduled[] = [];
  private seq = 0;
  private lastBeat = -1;
  private hashes = new Map<number, number>();
  /** Berapa kali kondisi laga tidak sama dan harus disalin ulang. */
  resyncs = 0;
  private asked = false;

  constructor(
    readonly role: Role,
    private send: (w: Wire) => void,
    private apply: (c: Command) => void,
    private resync: (state: string, tick: number) => void,
    private hashOf: () => number,
    private stateOf: () => string,
  ) {}

  /** Langkah terjauh yang boleh dijalankan sekarang (tuan rumah: tak terbatas). */
  limit(): number {
    return this.role === "host" ? Infinity : this.cap;
  }
  /** Pengali kecepatan: tamu yang tertinggal menyusul pelan-pelan. */
  pace(): number {
    return this.role === "guest" && this.cap - this.tick > BEHIND ? 1.6 : 1;
  }

  /** Pelatih memberi perintah: tuan rumah menjadwalkannya, tamu memintanya ke tuan rumah. */
  command(c: Command) {
    if (this.role === "guest") {
      this.send({ k: "minta", c });
      return;
    }
    const s: Scheduled = { ...c, at: this.tick, seq: ++this.seq };
    this.queue.push(s);
    this.send({ k: "cmd", c: s });
  }

  /** Dipanggil tepat sebelum langkah ke-`tick` (juga berulang selama laga membeku). */
  before(tick: number) {
    this.tick = tick;
    const due = this.queue
      .filter((c) => c.at <= tick)
      .sort((a, b) => a.at - b.at || a.seq - b.seq);
    if (!due.length) return;
    this.queue = this.queue.filter((c) => c.at > tick);
    for (const c of due) this.apply(c);
    // Tuan rumah: tamu harus bisa mencapai langkah ini juga (misalnya untuk ikut membeku saat time-out).
    this.beat(true);
  }

  /** Dipanggil setelah langkah selesai (`tick` = jumlah langkah sekarang). */
  after(tick: number) {
    this.tick = tick;
    if (this.role === "host") {
      if (tick % HASH_EVERY === 0)
        this.send({ k: "hash", tick, h: this.hashOf() });
      this.beat();
      return;
    }
    const want = this.hashes.get(tick);
    if (want === undefined) return;
    this.hashes.delete(tick);
    if (want !== this.hashOf() && !this.asked) {
      this.asked = true;
      this.send({ k: "salin-minta" });
    }
  }

  /** Tuan rumah: kirim detak setiap beberapa langkah (atau segera jika dipaksa). */
  private beat(force = false) {
    if (this.role !== "host") return;
    if (!force && this.tick - this.lastBeat < BEAT_EVERY) return;
    this.lastBeat = this.tick;
    this.send({ k: "detak", tick: this.tick });
  }

  receive(w: Wire) {
    switch (w.k) {
      case "detak":
        this.cap = Math.max(this.cap, w.tick);
        break;
      case "cmd":
        this.queue.push(w.c);
        break;
      case "minta":
        if (this.role === "host") this.command(w.c);
        break;
      case "hash":
        if (w.tick > this.tick) this.hashes.set(w.tick, w.h);
        break;
      case "salin-minta":
        if (this.role === "host")
          this.send({ k: "salin", tick: this.tick, state: this.stateOf() });
        break;
      case "salin":
        this.resyncs++;
        this.asked = false;
        this.hashes.clear();
        this.queue = this.queue.filter((c) => c.at >= w.tick);
        this.tick = w.tick;
        this.cap = Math.max(this.cap, w.tick);
        this.resync(w.state, w.tick);
        break;
    }
  }
}
