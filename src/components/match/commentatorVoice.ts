import { toSpeech } from "@/coach/voiceLines";

// Komentator bersuara memakai mesin suara bawaan browser/Windows (gratis, tanpa kunci API).

/** 0 = selingan (boleh dilewati), 1 = penting (antre), 2 = gol (memotong ucapan lain). */
export type Priority = 0 | 1 | 2;

const FILLER_GAP_MS = 5000;

function indonesianVoice(): SpeechSynthesisVoice | null {
  const all = window.speechSynthesis.getVoices().filter((v) => /^id([-_]|$)/i.test(v.lang));
  // Suara "Natural" terdengar paling manusiawi jika tersedia.
  return all.find((v) => /natural/i.test(v.name)) ?? all[0] ?? null;
}

export const voiceSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;
export const hasIndonesianVoice = () => voiceSupported() && indonesianVoice() !== null;

/** Daftar suara dimuat browser secara bertahap; beri tahu saat berubah. */
export function onVoicesChanged(cb: () => void): () => void {
  if (!voiceSupported()) return () => {};
  window.speechSynthesis.addEventListener("voiceschanged", cb);
  return () => window.speechSynthesis.removeEventListener("voiceschanged", cb);
}

export class CommentatorVoice {
  private enabled = true;
  private lastEnd = 0;
  private active = 0;

  /** onTalking dipakai untuk mengecilkan suara penonton selagi komentator bicara. */
  constructor(private onTalking: (talking: boolean) => void) {}

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) this.stop();
  }

  say(text: string, priority: Priority) {
    if (!this.enabled || !voiceSupported()) return;
    const voice = indonesianVoice();
    // Tanpa suara Indonesia lebih baik diam daripada dibaca dengan logat asing.
    if (!voice) return;
    if (priority === 0 && (this.active > 0 || Date.now() - this.lastEnd < FILLER_GAP_MS)) return;
    if (priority === 2) window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(toSpeech(text));
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = priority === 2 ? 1.2 : 1.1;
    u.pitch = priority === 2 ? 1.3 : 1.05;
    let closed = false;
    const done = () => {
      if (closed) return;
      closed = true;
      this.active = Math.max(0, this.active - 1);
      this.lastEnd = Date.now();
      if (this.active === 0) this.onTalking(false);
    };
    u.onend = done;
    u.onerror = done;
    this.active++;
    this.onTalking(true);
    window.speechSynthesis.speak(u);
  }

  stop() {
    if (voiceSupported()) window.speechSynthesis.cancel();
  }
}
