// Ukur seberapa sering berita AI lolos pemeriksa. Butuh Ollama menyala: npx tsx scripts/eval-news.ts
import { NEWS_SYSTEM, type NewsInput, newsProblem, newsPrompt, parseNews } from "../src/coach/news";

const base: NewsInput = { teamId: "esteh", oppId: "kerupuk", leaderId: "cilok", round: 3, totalRounds: 5, us: 2, them: 1, position: 3, points: 7, variant: 0, scorers: ["esteh-9", "esteh-9", "kerupuk-9"] };
const cases: NewsInput[] = [
  base,
  { ...base, us: 0, them: 2, scorers: ["kerupuk-9", "kerupuk-11"], points: 1, position: 6 },
  { ...base, us: 1, them: 1, scorers: ["esteh-9", "kerupuk-9"], points: 2 },
  { ...base, us: 0, them: 0, scorers: [], points: 2 },
  { ...base, teamId: "rendang", oppId: "bakso", us: 3, them: 0, scorers: ["rendang-9", "rendang-11", "rendang-10"], leaderId: "rendang", position: 1, points: 9, round: 5 },
];
async function main() {
  let ok = 0;
  let total = 0;
  for (const c of cases)
    for (const temperature of [0.8, 0.8, 0.5, 0.5]) {
      const res = await fetch("http://localhost:11434/api/chat", {
        method: "POST",
        body: JSON.stringify({
          model: process.env.OLLAMA_MODEL ?? "qwen3.5:4b",
          stream: false,
          think: false,
          messages: [
            { role: "system", content: NEWS_SYSTEM },
            { role: "user", content: newsPrompt(c) },
          ],
          options: { temperature, num_predict: 90, repeat_penalty: 1.15 },
        }),
      });
      const raw = (await res.json()).message?.content ?? "";
      const { headline, intro } = parseNews(raw);
      const problem = newsProblem(c, headline, intro);
      total++;
      if (!problem) ok++;
      console.log(`${problem ? `❌ ${problem}` : "✅"}\n   ${raw.replace(/\s+/g, " ")}`);
    }
  console.log(`\nLolos ${ok}/${total}`);
}
void main();
