// Generator angka acak dengan seed (mulberry32).
// Dengan seed yang sama, pertandingan berjalan PERSIS sama: berguna untuk
// pengujian, membandingkan taktik secara adil, dan melatih AI di Fase 3.

/** Mengembalikan angka acak 0..1 dan state berikutnya. */
export function nextRandom(state: number): [value: number, next: number] {
  let t = (state + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** Pembungkus praktis yang mengubah state di dalam objek yang diberikan. */
export function random(holder: { rng: number }): number {
  const [value, next] = nextRandom(holder.rng);
  holder.rng = next;
  return value;
}

/** Angka acak antara lo..hi. */
export const randRange = (holder: { rng: number }, lo: number, hi: number) => lo + random(holder) * (hi - lo);
