// Teriakan pelatih bergaya komik: kata besar, suara, dan pose dipilih dari isi instruksinya.

export type Pose = "kepal" | "tunjuk" | "marah" | "tenang";

export interface Shout {
  /** ID rekaman suara pelatih (lihat broadcast.ts). */
  voice: string;
  word: string;
  pose: Pose;
}

/** Urutan penting: aturan pertama yang cocok yang dipakai. */
const RULES: [RegExp, Shout][] = [
  [/\bganti\b|masukkan|keluarkan/, { voice: "p-ganti", word: "GANTI!", pose: "tunjuk" }],
  [/serangan balik|counter|langsung|\bcepat\b|umpan panjang|tembak/, { voice: "p-cepat", word: "SERBU!", pose: "tunjuk" }],
  [/(kurangi|turunkan|kendurkan|jangan)[^.]*(press|tekan|nekan)|bertahan|amankan|mundur|turunkan garis|parkir|jaga|tahan/, { voice: "p-bertahan", word: "MUNDUR!", pose: "marah" }],
  [/sayap|lebar|sisi|silang|crossing/, { voice: "p-sayap", word: "SAYAP!", pose: "tunjuk" }],
  [/tengah|rapat|sempit/, { voice: "p-tengah", word: "RAPAT!", pose: "marah" }],
  [/sabar|kuasai|pendek|tenang|pelan|tiki/, { voice: "p-sabar", word: "TENANG!", pose: "tenang" }],
  [/tekan|nekan|press|rebut|kejar|hajar|maju|naik|serang/, { voice: "p-tekan", word: "TEKAN!", pose: "kepal" }],
];

export function shoutFor(instruction: string): Shout {
  const text = instruction.toLowerCase();
  return RULES.find(([p]) => p.test(text))?.[1] ?? { voice: "p-ayo", word: "DENGAR!", pose: "kepal" };
}

/** Komentar analis untuk perubahan taktik terbesar, atau null jika taktiknya tetap. */
export function tacticLine(changes: { key: string; from: number; to: number }[]): string | null {
  const top = [...changes].sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from))[0];
  if (!top) return null;
  const name = { pressing: "pressing", defensiveLine: "garis", width: "lebar", directness: "gaya" }[top.key];
  return name ? `t-${name}-${top.to > top.from ? "naik" : "turun"}` : null;
}
