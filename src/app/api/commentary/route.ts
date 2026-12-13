import { fulltimeAnalysis, goalCommentary, type TeamSummary } from "@/coach/commentator";
import { OPPONENT_STYLES } from "@/coach/tactics";
import { LLMError } from "@/lib/ai";

const num = (v: unknown, max = 9999) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
const str = (v: unknown, max = 80) => (typeof v === "string" ? v.slice(0, max) : "");

function team(raw: unknown): TeamSummary {
  const t = (raw ?? {}) as Record<string, unknown>;
  return {
    name: str(t.name, 40),
    goals: num(t.goals, 99),
    shots: num(t.shots),
    passes: num(t.passes),
    steals: num(t.steals),
    saves: num(t.saves),
    possessionPct: num(t.possessionPct, 100),
    staminaPct: num(t.staminaPct, 100),
  };
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body bukan JSON yang valid." }, { status: 400 });
  }

  try {
    if (body.kind === "goal") {
      const text = await goalCommentary({
        scorerTeam: str(body.scorerTeam, 40),
        concedingTeam: str(body.concedingTeam, 40),
        scorerNumber: num(body.scorerNumber, 99),
        scorerName: str(body.scorerName, 40),
        ownGoal: body.ownGoal === true,
        minute: num(body.minute, 40),
        score: str(body.score, 100),
      });
      return Response.json({ text });
    }
    if (body.kind === "fulltime") {
      const style = OPPONENT_STYLES.find((s) => s.id === body.opponentId) ?? OPPONENT_STYLES[0];
      const instructions = Array.isArray(body.instructions)
        ? body.instructions.slice(-12).map((i: Record<string, unknown>) => ({
            minute: num(i.minute, 40),
            text: str(i.text, 200),
            changes: str(i.changes, 200),
          }))
        : [];
      const result = await fulltimeAnalysis({
        us: team(body.us),
        them: team(body.them),
        opponentStyle: `${style.name} (${style.desc.toLowerCase()})`,
        counter: style.counter,
        instructions,
      });
      return Response.json(result);
    }
    return Response.json({ error: "kind harus 'goal' atau 'fulltime'." }, { status: 400 });
  } catch (err) {
    console.error(err);
    const msg = err instanceof LLMError ? err.message : "Komentator sedang error.";
    return Response.json({ error: msg }, { status: 502 });
  }
}
