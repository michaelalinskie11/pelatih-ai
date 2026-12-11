// Fakta pertandingan & pengecek fakta untuk analisis AI.
// Murni kode (tanpa AI), jadi bisa diuji langsung: npx tsx scripts/test-factcheck.ts

export interface TeamSummary {
  name: string;
  goals: number;
  shots: number;
  passes: number;
  steals: number;
  saves: number;
  possessionPct: number;
  staminaPct: number;
}

export interface FulltimeInfo {
  us: TeamSummary;
  them: TeamSummary;
  opponentStyle: string;
  /** Penangkal terbaik menurut matriks simulasi. */
  counter: string;
  instructions: { minute: number; text: string; changes: string }[];
}

/** Bandingkan satu statistik dan tulis sebagai kalimat fakta. */
function compare(label: string, us: TeamSummary, them: TeamSummary, a: number, b: number, unit = "") {
  if (a === b) return `${label[0].toUpperCase()}${label.slice(1)} sama: ${a}${unit}.`;
  const [lead, lag, x, y] = a > b ? [us, them, a, b] : [them, us, b, a];
  return `${lead.name} unggul ${label} (${x}${unit} berbanding ${y}${unit} milik ${lag.name}).`;
}

/** Fakta pertandingan disusun oleh KODE, jadi pasti benar. AI hanya merangkai kalimat dari sini. */
export function matchFacts(f: FulltimeInfo): string[] {
  const { us, them } = f;
  const result = us.goals > them.goals ? "menang" : us.goals < them.goals ? "kalah" : "bermain seri";
  const facts = [
    `${us.name} ${result} ${us.goals}-${them.goals} melawan ${them.name} yang bermain dengan gaya ${f.opponentStyle}.`,
    compare("jumlah tembakan", us, them, us.shots, them.shots),
    compare("penguasaan bola", us, them, us.possessionPct, them.possessionPct, "%"),
    compare("rebutan bola", us, them, us.steals, them.steals),
    compare("penyelamatan kiper", us, them, us.saves, them.saves),
    compare("stamina akhir", us, them, us.staminaPct, them.staminaPct, "%"),
  ];
  if (f.instructions.length === 0) facts.push(`Pelatih ${us.name} tidak memberi instruksi apa pun sepanjang laga.`);
  for (const i of f.instructions) {
    facts.push(`Menit ${i.minute}, pelatih menginstruksikan "${i.text}" (${i.changes || "tanpa perubahan taktik"}).`);
  }
  return facts;
}

const NUMBER_WORDS = /\b(satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|belas|puluh|seratus|ratus)\b/i;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Pengecek fakta untuk analisis AI. Uji coba menemukan model kecil bisa:
 * - mengarang angka atau menulisnya dengan kata ("lima belas")
 * - membalik hasil ("Garuda menang 3-2" padahal kalah 2-3)
 * - menempelkan angka ke statistik yang salah ("gol sebanyak 14" padahal 14 itu tembakan)
 * Mengembalikan alasan penolakan, atau null jika lolos.
 */
export function factCheck(text: string, facts: string[], us: TeamSummary, them: TeamSummary): string | null {
  const allowed = new Set(facts.join(" ").match(/\d+/g) ?? []);
  const unknown = (text.match(/\d+/g) ?? []).filter((n) => !allowed.has(n));
  if (unknown.length) return `angka tidak dikenal: ${unknown.join(", ")}`;
  // "salah satu" bukan angka statistik, jadi dikecualikan.
  if (NUMBER_WORDS.test(text.replace(/salah satu/gi, ""))) return "angka ditulis dengan kata";

  // Hasil laga tim kita harus benar. Yang dicek adalah susunan kalimat "Garuda (FC) (berhasil)
  // (meraih) menang/kemenangan", bukan sekadar kata yang berdekatan, agar kalimat benar seperti
  // "Garuda kalah 2-3, kemenangan untuk Rajawali" tidak ikut ditolak.
  const ourName = escapeRegex(us.name.split(" ")[0]);
  const theirName = escapeRegex(them.name.split(" ")[0]);
  const claims = (result: string) =>
    new RegExp(
      `\\b${ourName}(\\s+fc)?(\\s+(berhasil|sukses|pun|akhirnya|harus))?(\\s+(meraih|mencatat|mengamankan|menelan|mengalami|menerima))?(\\s+sebuah)?\\s+(${result})\\b`,
      "i",
    );
  if (us.goals < them.goals && claims("menang|kemenangan|memenangkan|menang(i|kan)").test(text)) return "menyebut menang padahal kalah";
  if (us.goals > them.goals && claims("kalah|kekalahan|dikalahkan").test(text)) return "menyebut kalah padahal menang";
  if (us.goals !== them.goals) {
    // Skor terbalik (misalnya "3-2" padahal 2-3) hanya salah jika disebut untuk tim kita;
    // "Rajawali menang 3-2" tetap benar.
    for (const m of text.matchAll(new RegExp(`\\b${them.goals}\\s*-\\s*${us.goals}\\b`, "g"))) {
      const before = text.slice(Math.max(0, (m.index ?? 0) - 50), m.index);
      if (new RegExp(ourName, "i").test(before) && !new RegExp(theirName, "i").test(before)) return "skor terbalik";
    }
  }

  // Angka yang menempel pada kata "gol" harus jumlah gol yang sebenarnya.
  const goalCounts = new Set([String(us.goals), String(them.goals)]);
  for (const m of text.matchAll(/(\d+)\s+gol\b|\bgol\s+(?:sebanyak\s+)?(\d+)/gi)) {
    const n = m[1] ?? m[2];
    if (!goalCounts.has(n)) return `"${m[0]}" bukan jumlah gol`;
  }
  return null;
}

/** Analisis cadangan yang ditulis kode jika AI gagal lolos pengecekan fakta. */
export function fallbackAnalysis(facts: string[], counter: string): string {
  return `${facts.slice(0, 3).join(" ")}\n\nSaran: menurut data simulasi, penangkal terbaik untuk gaya lawan ini adalah ${counter}.`;
}
