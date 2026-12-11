import "server-only";
import { getProvider } from "@/lib/ai";
import { factCheck, fallbackAnalysis, type FulltimeInfo, matchFacts } from "./factcheck";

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

export async function goalCommentary(g: GoalInfo): Promise<string> {
  const provider = getProvider();
  const fact = g.ownGoal
    ? `Gol bunuh diri pemain ${g.concedingTeam} pada menit ${g.minute}, menguntungkan ${g.scorerTeam}. Skor sekarang ${g.score}.`
    : `${g.scorerName ? `${g.scorerName} (nomor ${g.scorerNumber})` : `Pemain nomor ${g.scorerNumber}`} dari ${g.scorerTeam} mencetak gol ke gawang ${g.concedingTeam} pada menit ${g.minute}. Skor sekarang ${g.score}.`;
  const raw = await provider.chat(
    [
      {
        role: "system",
        content:
          "Kamu komentator futsal Indonesia yang heboh dan lucu, seperti komentator TV. Tulis SATU atau DUA kalimat pendek reaksi atas gol berdasarkan fakta yang diberikan. Sebut nama pemain persis seperti yang diberikan, jangan mengarang nama atau kejadian lain, jangan menyingkat nama tim. Hanya teks komentar, tanpa tanda kutip, tanpa emoji.",
      },
      { role: "user", content: fact },
    ],
    { temperature: 0.95, maxTokens: 120 },
  );
  return clean(raw, 260) || `GOOOL! ${g.scorerTeam} mencetak gol di menit ${g.minute}!`;
}

export async function fulltimeAnalysis(f: FulltimeInfo): Promise<{ text: string; factChecked: boolean; source: "ai" | "kode" }> {
  const provider = getProvider();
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

  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await provider.chat(messages, { temperature: attempt ? 0.2 : 0.5, maxTokens: 320 });
    const text = clean(raw, 1400);
    const problem = text ? factCheck(text, facts, f.us, f.them) : "kosong";
    if (!problem) return { text, factChecked: true, source: "ai" };
    console.warn(`Analisis AI gagal cek fakta (percobaan ${attempt + 1}): ${problem}`);
  }
  return { text: fallbackAnalysis(facts, f.counter), factChecked: true, source: "kode" };
}
