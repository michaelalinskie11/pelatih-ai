// Suara stadion yang disintesis dengan Web Audio (tanpa file audio):
// gumam penonton, genderang suporter, gemuruh saat gol, tendangan bola, jaring, sarung tangan kiper,
// dan peluit wasit. Juga meja pencampur untuk suara komentator (broadcaster.ts).

/**
 * Perbandingan keras suara. Komentator sengaja lebih pelan daripada suara bola: yang di lapangan
 * terdengar dekat, yang di bilik siaran terdengar sebagai pendamping.
 */
const MIX = { crowd: 0.2, ball: 0.85, booth: 0.42, touchline: 0.6 };

export type BallSound = "tendang" | "rebut" | "papan" | "sarung" | "jaring";

export class StadiumAudio {
  private crowdBus: GainNode | null = null;
  private ballBus: GainNode | null = null;
  /** Jalur suara komentator dan teriakan pelatih, siap setelah start(). */
  booth: GainNode | null = null;
  touchline: GainNode | null = null;
  get context() {
    return this.ctx;
  }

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

    const bus = (gain: number, to: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = gain;
      g.connect(to);
      return g;
    };
    this.crowdBus = bus(1, this.master);
    this.ballBus = bus(MIX.ball, this.master);
    // Bilik siaran: dengung di bawah 70 Hz dibuang, suara dada dihangatkan, desis tajam diredam,
    // lalu volumenya diratakan dengan lembut. (Versi pertama membuang terlalu banyak suara rendah: cempreng.)
    const level = ctx.createDynamicsCompressor();
    level.threshold.value = -20;
    level.ratio.value = 3;
    level.connect(this.master);
    const eq = (type: BiquadFilterType, freq: number, gain = 0, q = 0.7) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.gain.value = gain;
      f.Q.value = q;
      return f;
    };
    const rumble = eq("highpass", 70);
    const warm = eq("lowshelf", 200, 4);
    const nasal = eq("peaking", 2600, -3, 1.1);
    const hiss = eq("highshelf", 5200, -6);
    rumble.connect(warm).connect(nasal).connect(hiss).connect(level);
    this.booth = bus(MIX.booth * 1.1, rumble);
    // Pinggir lapangan: sedikit di kiri, dengan gema pendek stadion.
    const pan = ctx.createStereoPanner();
    pan.pan.value = -0.35;
    pan.connect(this.master);
    this.touchline = bus(MIX.touchline, pan);
    const echo = ctx.createDelay(0.5);
    echo.delayTime.value = 0.17;
    const fade = bus(0.22, pan);
    this.touchline.connect(echo).connect(fade);
    fade.connect(echo);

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
    this.crowd.gain.value = MIX.crowd;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.06;
    lfo.connect(lfoGain).connect(this.crowd.gain);
    src.connect(band).connect(this.crowd).connect(this.crowdBus);
    src.start();
    lfo.start();
    this.drumTimer = window.setInterval(() => this.drums(), 250);
  }

  // ---------------- Genderang suporter: "dung dung, dung-dung-dung" ----------------
  private drumTimer = 0;
  private drumAt = 0;
  /** 0..1, naik saat timnya bersemangat. */
  private fire = 0;
  private drums() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    this.fire = Math.max(0, this.fire - 0.02);
    const beat = 0.32 - this.fire * 0.07;
    if (this.drumAt < ctx.currentTime) this.drumAt = ctx.currentTime + 0.1;
    while (this.drumAt < ctx.currentTime + 0.6) {
      [0, 2, 4, 5, 6].forEach((k) => this.thump(this.drumAt + k * beat, k < 4 ? 92 : 112, 0.05 + this.fire * 0.12, 0.24));
      this.drumAt += beat * (this.fire > 0.3 ? 8 : 16);
    }
  }

  /** Pukulan bernada rendah yang cepat meredup: genderang dan badan bola. */
  private thump(at: number, freq: number, peak: number, length: number, to: AudioNode | null = this.crowdBus) {
    const ctx = this.ctx;
    if (!ctx || !to) return;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(freq * 1.9, at);
    o.frequency.exponentialRampToValueAtTime(freq, at + length * 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    o.connect(g).connect(to);
    o.start(at);
    o.stop(at + length + 0.02);
  }

  /** Letupan derau pendek: kulit bola, jaring, sarung tangan. */
  private snap(at: number, freq: number, q: number, peak: number, length: number) {
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.ballBus) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    src.connect(f).connect(g).connect(this.ballBus);
    src.start(at, Math.random() * 2, length + 0.02);
  }

  /** Jepretan kamera wartawan: dua atau tiga klik cepat. */
  shutter() {
    const ctx = this.ctx;
    if (!ctx) return;
    const n = 2 + Math.floor(Math.random() * 2);
    for (let k = 0; k < n; k++) this.snap(ctx.currentTime + k * (0.09 + Math.random() * 0.05), 4200, 1.4, 0.9, 0.03);
  }

  /** Suara bola. `power` 0..1. */
  ball(kind: BallSound, power = 0.5) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const vary = 0.93 + Math.random() * 0.14;
    if (kind === "tendang") {
      this.thump(now, (115 - power * 35) * vary, 0.35 + power * 0.55, 0.11 + power * 0.06, this.ballBus);
      this.snap(now, 1500 * vary, 0.8, 0.5 + power * 1.1, 0.035 + power * 0.02);
    } else if (kind === "rebut") {
      this.thump(now, 130 * vary, 0.3, 0.08, this.ballBus);
      this.snap(now, 900, 0.7, 0.4, 0.05);
    } else if (kind === "papan") {
      this.thump(now, 75 * vary, 0.5, 0.2, this.ballBus);
      this.snap(now, 420, 1.2, 0.9, 0.09);
    } else if (kind === "sarung") {
      this.snap(now, 1100 * vary, 0.9, 2, 0.07);
      this.thump(now, 150, 0.45, 0.09, this.ballBus);
    } else {
      // Jaring: gesekan panjang yang melembut.
      this.snap(now, 3200, 0.5, 1.3, 0.4);
      this.snap(now + 0.05, 1900, 0.5, 0.8, 0.55);
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  /** Kecilkan penonton (bukan suara bola) selagi komentator bicara, seperti siaran TV. */
  duck(on: boolean) {
    if (this.crowdBus && this.ctx) this.crowdBus.gain.setTargetAtTime(on ? 0.6 : 1, this.ctx.currentTime, 0.2);
  }

  /** Ledakan suara penonton: dipakai untuk gol (besar) dan tembakan (kecil). */
  private swell(peak: number, attack: number, hold: number, release: number, freq: number) {
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.crowdBus) return;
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
    src.connect(band).connect(g).connect(this.crowdBus);
    src.start(now);
    src.stop(now + attack + hold + release + 0.1);
  }

  goal() {
    this.fire = 1;
    this.swell(1.3, 0.35, 2.2, 3.5, 900);
    // Lapisan tinggi seperti teriakan bersama.
    this.swell(0.5, 0.2, 1.4, 2.5, 1800);
  }

  shot() {
    this.fire = Math.max(this.fire, 0.45);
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
    window.clearInterval(this.drumTimer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
