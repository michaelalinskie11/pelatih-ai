// Model bahasa kecil kadang salah menulis nama ("Redang Madrid"). Kata yang beda satu huruf dari
// nama yang seharusnya hampir pasti salah eja.

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** Kata di `text` yang beda satu huruf dari salah satu nama, atau null. */
export function nearMiss(names: string[], text: string): string | null {
  const words = (t: string) => t.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  const known = new Set(names.flatMap(words).filter((w) => w.length >= 6));
  const exact = new Set(names.flatMap(words));
  for (const w of words(text)) {
    if (w.length < 5 || exact.has(w)) continue;
    for (const k of known) if (distance(w, k) === 1) return w;
  }
  return null;
}
