import "server-only";
import type { LLMProvider } from "@/lib/ai";
import { within } from "@/lib/ai/patience";
import { factCheck, fallbackAnalysis, type FulltimeInfo, matchFacts } from "./factcheck";
import { nearMiss } from "./spelling";

export type { FulltimeInfo, TeamSummary } from "./factcheck";

// Komentator & analis AI. AI hanya diberi fakta yang benar-benar terjadi
// dan diminta tidak mengarang kejadian lain.

export interface GoalInfo {
  scorerTeam: string;
  concedingTeam: string;
  scorerNumber: number;
  /** Nama pemain (fiktif, dari data tim). Komentator boleh menyebutnya. */
  scorerName?: string;
  ownGoal: boolean;
  minute: number;
  score: string;
}

const clean = (text: string, max: number) =>
  text
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .slice(0, max);

/** Komentar cadangan buatan kode (selalu benar), dipakai jika jawaban AI meragukan. */
export function fallbackGoalLine(g: GoalInfo, pick = Math.random()): string {
  if (g.ownGoal) {
    const lines = [
      `Aduh, aduh! Gol bunuh diri dari pemain ${g.concedingTeam}. Hadiah gratis untuk ${g.scorerTeam}, skor jadi ${g.score}!`,
      `Salah alamat! Bola masuk ke gawang sendiri, ${g.scorerTeam} kebagian rezeki. Skor ${g.score}.`,
    ];
    return lines[Math.floor(pick * lines.length)];
  }
  const who = g.scorerName ?? `pemain nomor ${g.scorerNumber}`;
  const lines = [
    `GOOOL! ${who} membobol gawang ${g.concedingTeam}! Skor sekarang ${g.score}!`,
    `Tidak terbendung! ${who} menjebol jala ${g.concedingTeam} di menit ${g.minute}. Skor ${g.score}!`,
    `${who} lagi panas-panasnya! ${g.scorerTeam} mencetak gol, skor jadi ${g.score}!`,
  ];
  return lines[Math.floor(pick * lines.length)];
}

/**
 * Cek sederhana komentar AI: harus menyebut nama tim/pemain persis, dan tidak
 * boleh menulis skor yang berbeda dari skor sebenarnya.
 */
export function goalLineOk(g: GoalInfo, text: string): boolean {
  if (!text || text.length < 12 || text.length > 200) return false;
  // Menit yang disebut harus sama dengan menit gol.
  for (const m of text.matchAll(/menit\s*(?:ke-?\s*)?(\d+)/gi)) if (Number(m[1]) !== g.minute) return false;
  const lower = text.toLowerCase();
  const mentions = g.ownGoal
    ? lower.includes(g.scorerTeam.toLowerCase()) || lower.includes(g.concedingTeam.toLowerCase())
    : g.scorerName
      ? lower.includes(g.scorerName.toLowerCase()) // nama pencetak gol harus ditulis persis
      : lower.includes(g.scorerTeam.toLowerCase());
  if (!mentions) return false;
  // Angka yang ditulis dengan kata ("tiga puluh empat menit") tidak bisa dicocokkan dengan data.
  if (/\b(puluh|belas|sepuluh|sebelas)\b/i.test(text)) return false;
  if (nearMiss([g.scorerTeam, g.concedingTeam, g.scorerName ?? ""], text)) return false;
  const scores = text.match(/\b\d+\s*[-–:]\s*\d+\b/g) ?? [];
  // g.score berbentuk "Tim A 1 - 0 Tim B": ambil bagian angkanya saja.
  const want = (g.score.match(/\d+\s*-\s*\d+/)?.[0] ?? "").replace(/\s/g, "");
  return scores.every((sc) => sc.replace(/\s/g, "").replace(/[–:]/, "-") === want);
}

export async function goalCommentary(g: GoalInfo, provider: LLMProvider | null): Promise<string> {
  if (!provider) return fallbackGoalLine(g);
  const fact = g.ownGoal
    ? `Gol bunuh diri pemain ${g.concedingTeam} pada menit ${g.minute}, menguntungkan ${g.scorerTeam}. Skor sekarang ${g.score}.`
    : `${g.scorerName ? `${g.scorerName} (nomor ${g.scorerNumber})` : `Pemain nomor ${g.scorerNumber}`} dari ${g.scorerTeam} mencetak gol ke gawang ${g.concedingTeam} pada menit ${g.minute}. Skor sekarang ${g.score}.`;
  // Dua percobaan; jika AI tetap ngawur, pakai komentar buatan kode.
  for (const temperature of [0.8, 0.5]) {
    try {
      const raw = await within(provider.chat(
        [
          {
            role: "system",
            content:
              "Kamu komentator futsal Indonesia yang heboh dan lucu, seperti komentator TV. Tulis SATU atau DUA kalimat pendek (paling banyak 25 kata) reaksi atas gol berdasarkan fakta yang diberikan, dalam bahasa Indonesia yang baku dan mudah dibaca. Sebut nama pemain dan nama tim persis seperti yang diberikan, jangan mengarang nama, merek, gelar, atau kejadian lain, jangan menyingkat nama tim. Hanya teks komentar, tanpa tanda kutip, tanpa emoji.",
          },
          { role: "user", content: fact },
        ],
        { temperature, maxTokens: 90 },
      ), 10_000);
      const text = clean(raw, 260);
      if (goalLineOk(g, text)) return text;
    } catch {
      break;
    }
  }
  return fallbackGoalLine(g);
}

export async function fulltimeAnalysis(f: FulltimeInfo, provider: LLMProvider | null): Promise<{ text: string; factChecked: boolean; source: "ai" | "kode" }> {
  const facts = matchFacts(f);
  const messages = [
    {
      role: "system" as const,
      content: `Kamu analis taktik futsal. Tulis analisis singkat untuk pelatih ${f.us.name} dalam bahasa Indonesia yang santai.
Format (maksimal 3 kalimat ditambah saran):
- 2-3 kalimat pendek yang menjelaskan hasil laga, mengutip beberapa angka dari daftar FAKTA.
- 1 kalimat pendek diawali "Saran:" yang memakai SARAN BERBASIS DATA.
Aturan ketat: hasil laga (menang/kalah/seri) dan skor harus PERSIS seperti di FAKTA. Hanya pakai angka yang tertulis di FAKTA dan pasangkan dengan statistik yang benar (tembakan tetap tembakan, gol tetap gol). Tulis angka dengan digit (contoh: 14, bukan "empat belas"). Jangan mengarang kejadian lain. Tanpa judul, tanpa poin-poin.`,
    },
    {
      role: "user" as const,
      content: `FAKTA:\n${facts.map((x) => `- ${x}`).join("\n")}\n\nSARAN BERBASIS DATA (dari ratusan simulasi): melawan gaya ini, yang paling efektif adalah ${f.counter}.`,
    },
  ];

  for (let attempt = 0; provider && attempt < 2; attempt++) {
    let raw: string;
    try {
      raw = await within(provider.chat(messages, { temperature: attempt ? 0.2 : 0.5, maxTokens: 320 }), 20_000);
    } catch (err) {
      console.error("Analisis AI gagal:", err instanceof Error ? err.message.slice(0, 300) : err);
      break;
    }
    const text = clean(raw, 1400);
    const problem = text ? factCheck(text, facts, f.us, f.them) : "kosong";
    if (!problem) return { text, factChecked: true, source: "ai" };
    console.warn(`Analisis AI gagal cek fakta (percobaan ${attempt + 1}): ${problem}`);
  }
  return { text: fallbackAnalysis(facts, f.counter), factChecked: true, source: "kode" };
}
