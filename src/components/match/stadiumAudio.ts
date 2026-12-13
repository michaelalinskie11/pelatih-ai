// Suara stadion yang disintesis dengan Web Audio (tanpa file audio):
// gumam penonton terus-menerus, gemuruh saat gol, "uuuh" saat tembakan, dan peluit wasit.

export class StadiumAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private crowd: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted = false;

  /** Harus dipanggil setelah ada interaksi pengguna (aturan autoplay browser). */
  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Derau "pink" (lebih lembut dari derau putih), 3 detik, diputar berulang.
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let b0 = 0,
        b1 = 0,
        b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
      }
    }
    this.noise = buf;

    // Gumam penonton: derau disaring ke rentang suara manusia, naik-turun pelan.
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 650;
    band.Q.value = 0.6;
    this.crowd = ctx.createGain();
    this.crowd.gain.value = 0.22;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.06;
    lfo.connect(lfoGain).connect(this.crowd.gain);
    src.connect(band).connect(this.crowd).connect(this.master);
    src.start();
    lfo.start();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  /** Kecilkan suara stadion selagi komentator bicara, seperti siaran TV. */
  duck(on: boolean) {
    if (this.master && this.ctx && !this.muted) this.master.gain.setTargetAtTime(on ? 0.4 : 0.9, this.ctx.currentTime, 0.15);
  }

  /** Ledakan suara penonton: dipakai untuk gol (besar) dan tembakan (kecil). */
  private swell(peak: number, attack: number, hold: number, release: number, freq: number) {
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.master) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.setValueAtTime(freq * 0.7, now);
    band.frequency.linearRampToValueAtTime(freq, now + attack);
    band.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + attack);
    g.gain.setValueAtTime(peak, now + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, now + attack + hold + release);
    src.connect(band).connect(g).connect(this.master);
    src.start(now);
    src.stop(now + attack + hold + release + 0.1);
  }

  goal() {
    this.swell(1.3, 0.35, 2.2, 3.5, 900);
    // Lapisan tinggi seperti teriakan bersama.
    this.swell(0.5, 0.2, 1.4, 2.5, 1800);
  }

  shot() {
    this.swell(0.35, 0.25, 0.3, 1.2, 750);
  }

  /** Peluit wasit: dua nada tinggi bergetar cepat. */
  whistle(count = 1, long = false) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    for (let k = 0; k < count; k++) {
      const start = ctx.currentTime + k * 0.45;
      const dur = long && k === count - 1 ? 0.9 : 0.28;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
      g.gain.setValueAtTime(0.16, start + dur - 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      const trill = ctx.createOscillator();
      trill.frequency.value = 28;
      const trillGain = ctx.createGain();
      trillGain.gain.value = 120;
      trill.connect(trillGain);
      for (const f of [2950, 3150]) {
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.value = f;
        trillGain.connect(o.frequency);
        o.connect(g);
        o.start(start);
        o.stop(start + dur + 0.05);
      }
      g.connect(this.master);
      trill.start(start);
      trill.stop(start + dur + 0.05);
    }
  }

  stop() {
    void this.ctx?.close();
    this.ctx = null;
  }
}
