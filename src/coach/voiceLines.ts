// Kalimat pendek untuk komentator bersuara. Dibuat oleh kode dari kejadian nyata di
// simulasi: harus langsung terucap, sedangkan AI lokal butuh beberapa detik untuk menjawab.

const pickFrom = (lines: string[], pick: number) => lines[Math.min(lines.length - 1, Math.floor(pick * lines.length))];

export const kickoffLine = (home: string, away: string, pick = Math.random()) =>
  pickFrom([`Selamat datang di Liga Jajanan! ${home} melawan ${away}. Pertandingan dimulai!`, `Peluit berbunyi! ${home} menghadapi ${away}!`], pick);

export const goalShout = (scorer: string | null, team: string, pick = Math.random()) =>
  scorer ? pickFrom([`Gooool! ${scorer}!`, `Gol! Gol! Gol! ${scorer} untuk ${team}!`, `Masuk! ${scorer} mencetak gol!`], pick) : `Aduh, gol bunuh diri! Gol untuk ${team}!`;

export const shotLine = (who: string, pick = Math.random()) => pickFrom([`${who} menembak!`, `Tembakan dari ${who}!`, `${who} mencoba peruntungan!`], pick);

export const saveLine = (team: string, pick = Math.random()) => pickFrom([`Ditepis kiper ${team}!`, `Kiper ${team} menyelamatkan gawangnya!`, `Aman! Bola diamankan kiper ${team}.`], pick);

export const subLine = (incoming: string, team: string) => `Pergantian pemain. ${incoming} masuk untuk ${team}.`;

export function fulltimeLine(home: string, away: string, h: number, a: number): string {
  if (h === a) return `Pertandingan selesai! ${home} dan ${away} bermain imbang, ${h} sama.`;
  const [win, lose, x, y] = h > a ? [home, away, h, a] : [away, home, a, h];
  return `Pertandingan selesai! ${win} mengalahkan ${lose}, ${x} - ${y}!`;
}

/** Rapikan teks tulisan agar enak dibacakan mesin suara. */
export function toSpeech(text: string): string {
  return text
    .replace(/(\d+)\s*[-–]\s*(\d+)/g, (_, a, b) => `${a === "0" ? "kosong" : a}, ${b === "0" ? "kosong" : b}`)
    .replace(/\b0 sama\b/g, "kosong sama")
    .replace(/\bGO{2,}L+\b/gi, "Gol")
    .replace(/\bJr\./g, "Junior")
    .replace(/\bke-(\d+)/g, "ke $1")
    .replace(/[*_#"“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
