// "Harian Jajanan": koran liga setelah tiap pekan.
// Pembagian tugas: AI menulis judul + satu kalimat pembuka jenaka, KODE menulis semua faktanya.
// Hasil ukur pada model lokal 4B: menulis seluruh berita gagal 20 dari 20; menulis judul + pembuka
// lolos 9 dari 20 tetapi leluconnya tidak masuk akal. Karena itu model lokal memakai naskah tulisan
// tangan (newsLines.ts), dan AI hanya menulis jika penyedianya model besar (Gemini/Groq).
// Ukur ulang dengan: npx tsx scripts/eval-news.ts

import { type League, type News, standings } from "@/game/league";
import { teamById } from "@/game/teams";
import { factCheck, type TeamSummary } from "./factcheck";
import { NEWS_LINES, SHARED_LINES } from "./newsLines";

export interface NewsInput {
  round: number;
  totalRounds: number;
  teamId: string;
  oppId: string;
  us: number;
  them: number;
  /** ID profil pencetak gol kedua tim, satu entri per gol. */
  scorers: string[];
  position: number;
  points: number;
  leaderId: string;
  /** Urutan naskah: naik satu tiap kali hasil yang sama (menang/seri/kalah) terjadi lagi di musim ini. */
  variant: number;
}

export function newsInput(l: League, round: number): NewsInput | null {
  const r = l.results.find((x) => x.round === round && (x.home === l.teamId || x.away === l.teamId));
  if (!r) return null;
  const table = standings(l.results.filter((x) => x.round <= round));
  const atHome = r.home === l.teamId;
  const position = table.findIndex((t) => t.teamId === l.teamId);
  const outcome = (x: typeof r) => Math.sign(x.home === l.teamId ? x.hg - x.ag : x.ag - x.hg);
  const earlier = l.results.filter((x) => x.round < round && (x.home === l.teamId || x.away === l.teamId) && outcome(x) === outcome(r)).length;
  return {
    round: round + 1,
    totalRounds: l.fixtures.length,
    teamId: l.teamId,
    oppId: atHome ? r.away : r.home,
    us: atHome ? r.hg : r.ag,
    them: atHome ? r.ag : r.hg,
    scorers: r.scorers,
    position: position + 1,
    points: table[position].points,
    leaderId: table[0].teamId,
    variant: (l.seed % 97) + earlier,
  };
}

const scorerNames = (n: NewsInput, teamId: string) => {
  const squad = teamById(teamId).squad;
  const count = new Map<string, number>();
  for (const id of n.scorers) {
    const p = squad.find((x) => x.id === id);
    if (p) count.set(p.name, (count.get(p.name) ?? 0) + 1);
  }
  return [...count].map(([name, g]) => (g > 1 ? `${name} (${g} gol)` : name)).join(", ");
};

export function newsFacts(n: NewsInput): string[] {
  const us = teamById(n.teamId).name;
  const them = teamById(n.oppId).name;
  const facts = [
    n.us > n.them ? `${us} menang ${n.us}-${n.them} atas ${them}.` : n.us < n.them ? `${us} kalah ${n.us}-${n.them} dari ${them}.` : `${us} bermain seri ${n.us}-${n.them} melawan ${them}.`,
  ];
  const a = scorerNames(n, n.teamId);
  const b = scorerNames(n, n.oppId);
  if (a) facts.push(`Pencetak gol ${us}: ${a}.`);
  if (b) facts.push(`Pencetak gol ${them}: ${b}.`);
  if (n.us + n.them === 0) facts.push("Tidak ada gol tercipta.");
  facts.push(`Setelah pekan ${n.round} dari ${n.totalRounds}, ${us} berada di peringkat ${n.position} dengan ${n.points} poin.`);
  const leader = teamById(n.leaderId).name;
  facts.push(n.round >= n.totalRounds ? `${leader} keluar sebagai juara musim ini.` : `${leader} memimpin klasemen.`);
  return facts;
}

const summary = (name: string, goals: number): TeamSummary => ({ name, goals, shots: 0, passes: 0, steals: 0, saves: 0, possessionPct: 0, staminaPct: 0 });

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** Kata yang beda satu huruf dari nama tim/pemain ("Keripuk", "Borusia"), atau null. */
export function misspelledName(n: NewsInput, text: string): string | null {
  const words = (t: string) => t.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  const names = [n.teamId, n.oppId, n.leaderId].flatMap((id) => [teamById(id).name, ...teamById(id).squad.map((p) => p.name)]);
  const known = new Set(names.flatMap(words).filter((w) => w.length >= 6));
  for (const w of words(text)) {
    if (w.length < 5 || known.has(w)) continue;
    for (const k of known) if (distance(w, k) === 1) return w;
  }
  return null;
}

/** Alasan judul/kalimat pembuka AI ditolak, atau null jika layak terbit. */
export function newsProblem(n: NewsInput, headline: string, intro: string): string | null {
  const text = `${headline}. ${intro}`;
  if (headline.length < 8 || headline.length > 60) return "panjang judul";
  if (intro.length < 25 || intro.length > 190) return "panjang pembuka";
  if (/\d/.test(text)) return "memuat angka (bagian kode)";
  if (/["“”*{}]/.test(text)) return "memuat kutipan atau format aneh";
  if (/\b(juara|piala|trofi|klasemen|peringkat)\b/i.test(text)) return "menyinggung klasemen (bagian kode)";
  const wrong = misspelledName(n, text);
  if (wrong) return `nama salah eja: ${wrong}`;
  if (n.us === n.them && /\b(menang|kemenangan|mengalahkan|menaklukkan|kalah|kekalahan|takluk|tumbang)\b/i.test(text)) return "menyebut pemenang padahal seri";
  if (n.us > n.them && /\b(kalah|kekalahan|takluk|tumbang|seri|imbang)\b/i.test(intro)) {
    // "Bakso kalah" boleh jika memang lawan yang kalah dan disebut tepat sebelumnya.
    const opp = teamById(n.oppId).name;
    if (!new RegExp(`${opp}[^.,]{0,30}\\b(kalah|takluk|tumbang)`, "i").test(intro)) return "hasil terbalik";
  }
  if (n.us < n.them && /\b(menang|kemenangan|seri|imbang)\b/i.test(intro)) {
    const opp = teamById(n.oppId).name;
    if (!new RegExp(`${opp}[^.,]{0,30}\\b(menang|kemenangan)`, "i").test(intro)) return "hasil terbalik";
  }
  return factCheck(text, newsFacts(n), summary(teamById(n.teamId).name, n.us), summary(teamById(n.oppId).name, n.them));
}

/** Pisahkan jawaban AI (baris pertama judul, sisanya pembuka) dan bersihkan label/tanda kutip. */
export function parseNews(raw: string): { headline: string; intro: string } {
  const lines = raw
    .split("\n")
    .map((l) => l.replace(/^\s*(judul|pembuka|kalimat)\s*:\s*/i, "").replace(/^["'“]+|["'”]+$/g, "").trim())
    .filter(Boolean);
  return { headline: (lines[0] ?? "").replace(/\.$/, ""), intro: lines[1] ?? "" };
}

export const composeNews = (n: NewsInput, headline: string, intro: string): News => ({ headline, body: `${intro} ${newsFacts(n).join(" ")}`, source: "ai" });

/** Berita dari naskah tulisan tangan. Judul baru terulang setelah semua naskah untuk hasil itu terpakai. */
export function fallbackNews(n: NewsInput): News {
  const outcome = n.us > n.them ? "menang" : n.us < n.them ? "kalah" : "seri";
  const lines = [...NEWS_LINES[n.teamId][outcome], ...SHARED_LINES[outcome]];
  const [headline, intro] = lines[n.variant % lines.length];
  return { ...composeNews(n, headline, intro.replaceAll("{lawan}", teamById(n.oppId).name)), source: "kode" };
}

export const NEWS_SYSTEM = `Kamu redaktur koran olahraga jenaka "Harian Jajanan". Semua tim bernama makanan.
Jawab dengan TEPAT dua baris:
Judul: paling banyak 6 kata, heboh, memakai permainan kata makanan
Pembuka: satu kalimat lucu paling banyak 18 kata tentang jalannya hasil itu
Aturan: bahasa Indonesia yang baku dan wajar. Jangan menulis angka, skor, klasemen, kutipan, atau nama pemain. Nama tim ditulis persis.

Contoh untuk "Bakso München menang telak atas Inter Cilok.":
Judul: Kuah Bakso Kelewat Panas
Pembuka: Bakso München tampil mendidih sejak awal dan membuat lawannya pulang sambil meniup lidah.

Contoh untuk "Sporting Sambal Ijo kalah tipis dari Rendang Madrid.":
Judul: Sambal Ijo Lupa Cabainya
Pembuka: Sporting Sambal Ijo datang dengan janji pedas, tetapi yang tersaji cuma rasa tomat.

Contoh untuk "Borussia Kerupuk bermain seri melawan Es Teh Manis United.":
Judul: Kerupuk Kecemplung Es Teh
Pembuka: Borussia Kerupuk dan Es Teh Manis United sama-sama lapar, tetapi tidak ada yang sampai kenyang.`;

/** Yang diberitahukan ke AI: hasil tanpa angka, jadi tidak ada angka yang bisa salah disalin. */
export function newsPrompt(n: NewsInput): string {
  const us = teamById(n.teamId).name;
  const them = teamById(n.oppId).name;
  const wide = Math.abs(n.us - n.them) >= 2;
  const result =
    n.us > n.them ? `menang ${wide ? "telak atas" : "tipis atas"}` : n.us < n.them ? `kalah ${wide ? "telak dari" : "tipis dari"}` : n.us ? "bermain seri melawan" : "bermain seri tanpa gol melawan";
  return `${us} ${result} ${them}.`;
}
