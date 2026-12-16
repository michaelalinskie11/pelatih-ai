// Pemutar suara komentator dan teriakan pelatih. Rekamannya ikut di dalam permainan
// (public/suara), jadi terdengar sama di semua browser dan tanpa internet.

import type { Priority } from "@/coach/director";

/** id → [berkas, mulai, lama] dalam detik. */
type Index = Record<string, [pack: string, start: number, length: number]>;

const DIR = "/suara/";
/** Jeda antar-kalimat dalam satu rangkaian (detik). */
const BREATH = 0.12;
/**
 * Komentator diputar sedikit lebih lambat agar tiap kata jelas. Rekaman kedua sudah memakai suara
 * yang lebih berat dan tenang (masukan pengguna: versi pertama terlalu cepat dan cempreng), jadi
 * perlambatannya cukup sedikit. Teriakan pelatih tetap apa adanya.
 */
const BOOTH_RATE = 0.96;

export class Broadcaster {
  private index: Index = {};
  private packs = new Map<string, AudioBuffer>();
  private queue: string[] = [];
  private current: { source: AudioBufferSourceNode; gain: GainNode; priority: Priority } | null = null;
  private lastEnd = 0;
  private enabled = true;
  private closed = false;
  ready = false;

  constructor(
    private ctx: AudioContext,
    private booth: AudioNode,
    private touchline: AudioNode,
    private onTalking: (talking: boolean) => void,
  ) {}

  async load(packs: string[]) {
    const index = (await (await fetch(`${DIR}index.json`)).json()) as Index;
    await Promise.all(
      packs.map(async (p) => {
        const data = await (await fetch(`${DIR}${p}.mp3`)).arrayBuffer();
        if (!this.closed) this.packs.set(p, await this.ctx.decodeAudioData(data));
      }),
    );
    this.index = index;
    this.ready = true;
    this.lastEnd = this.ctx.currentTime;
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) this.hush();
  }

  /** Sudah berapa detik tidak ada yang bicara (0 jika sedang bicara). */
  get quiet(): number {
    return this.current ? 0 : this.ctx.currentTime - this.lastEnd;
  }

  say(ids: string[], priority: Priority) {
    if (!this.enabled || !this.ready || !ids.length) return;
    if (this.current) {
      if (priority <= this.current.priority && priority < 2) return; // komentator tidak boleh tertinggal dari laga
      this.hush();
    }
    this.queue = [...ids];
    this.advance(priority);
  }

  /** Ucapkan setelah yang sedang berjalan selesai (misalnya tanggapan atas instruksi pelatih). */
  follow(ids: string[]) {
    if (!this.enabled || !this.ready) return;
    if (this.current) this.queue.push(...ids);
    else this.say(ids, 1);
  }

  /** Teriakan dari pinggir lapangan; komentator yang sedang mengisi waktu mengalah. */
  shout(id: string): number {
    if (!this.ready) return 0;
    if (this.current && this.current.priority < 2) this.hush();
    const clip = this.node(id);
    if (!clip) return 0;
    clip.source.connect(this.touchline);
    clip.start();
    this.lastEnd = this.ctx.currentTime + clip.length;
    return clip.length;
  }

  private node(id: string, rate = 1) {
    const entry = this.index[id];
    const buffer = entry && this.packs.get(entry[0]);
    if (!buffer) return null;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    return { source, length: entry[2] / rate, start: () => source.start(this.ctx.currentTime + BREATH, entry[1], entry[2]) };
  }

  private advance(priority: Priority): void {
    const id = this.queue.shift();
    const clip = id ? this.node(id, BOOTH_RATE) : null;
    if (!clip) {
      if (this.queue.length) return this.advance(priority);
      if (this.current) this.lastEnd = this.ctx.currentTime;
      this.current = null;
      return this.onTalking(false);
    }
    const gain = this.ctx.createGain();
    clip.source.connect(gain).connect(this.booth);
    const me = { source: clip.source, gain, priority };
    this.current = me;
    this.onTalking(true);
    clip.source.onended = () => {
      if (this.current === me) this.advance(priority);
    };
    clip.start();
  }

  /** Berhenti bicara dengan halus. */
  hush() {
    this.queue = [];
    const c = this.current;
    if (!c) return;
    this.current = null;
    this.lastEnd = this.ctx.currentTime;
    c.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    c.source.stop(this.ctx.currentTime + 0.2);
    this.onTalking(false);
  }

  close() {
    this.closed = true;
    this.enabled = false;
    this.hush();
  }
}
