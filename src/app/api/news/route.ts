import { composeNews, fallbackNews, NEWS_SYSTEM, type NewsInput, newsProblem, newsPrompt, parseNews } from "@/coach/news";
import { TEAMS } from "@/game/teams";
import { getProvider } from "@/lib/ai";

const int = (v: unknown, min: number, max: number) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));
const teamId = (v: unknown) => TEAMS.find((t) => t.id === v)?.id;

export async function POST(request: Request) {
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return Response.json({ error: "Body bukan JSON yang valid." }, { status: 400 });
  }
  const [mine, opp, leader] = [teamId(b?.teamId), teamId(b?.oppId), teamId(b?.leaderId)];
  if (!mine || !opp || !leader) return Response.json({ error: "Tim tidak dikenal." }, { status: 400 });
  const input: NewsInput = {
    teamId: mine,
    oppId: opp,
    leaderId: leader,
    round: int(b.round, 1, 99),
    totalRounds: int(b.totalRounds, 1, 99),
    us: int(b.us, 0, 99),
    them: int(b.them, 0, 99),
    position: int(b.position, 1, 6),
    points: int(b.points, 0, 99),
    scorers: Array.isArray(b.scorers) ? b.scorers.filter((s): s is string => typeof s === "string").slice(0, 60) : [],
  };

  // Model lokal kecil belum sanggup melucu dalam bahasa Indonesia (lihat catatan di news.ts).
  const provider = getProvider();
  if (provider.label.startsWith("ollama/")) return Response.json(fallbackNews(input));

  // Tiga percobaan dengan AI; jika tetap meragukan atau AI mati, terbitkan berita buatan kode.
  for (const temperature of [0.9, 0.7, 0.5]) {
    try {
      const raw = await provider.chat(
        [
          { role: "system", content: NEWS_SYSTEM },
          { role: "user", content: newsPrompt(input) },
        ],
        { temperature, maxTokens: 90 },
      );
      const { headline, intro } = parseNews(raw);
      const problem = newsProblem(input, headline, intro);
      if (!problem) return Response.json(composeNews(input, headline, intro));
      console.warn(`Berita AI ditolak: ${problem}`);
    } catch (err) {
      console.warn("Berita AI gagal:", err instanceof Error ? err.message : err);
    }
  }
  return Response.json(fallbackNews(input));
}
