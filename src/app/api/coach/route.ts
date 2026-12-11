import { askCoach, MAX_INSTRUCTION } from "@/coach/coach";
import { BALANCED, OPPONENT_STYLES, TACTIC_KEYS } from "@/coach/tactics";
import { LLMError } from "@/lib/ai";
import type { Tactics } from "@/sim/types";

const clamp01 = (n: unknown, fallback: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
};

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body bukan JSON yang valid." }, { status: 400 });
  }

  const instruction = typeof body.instruction === "string" ? body.instruction.trim() : "";
  if (!instruction) return Response.json({ error: "Instruksi kosong." }, { status: 400 });
  if (instruction.length > MAX_INSTRUCTION) {
    return Response.json({ error: `Instruksi maksimal ${MAX_INSTRUCTION} karakter.` }, { status: 400 });
  }

  // Jangan percaya data dari browser begitu saja: rapikan semua angka.
  const raw = (body.current ?? {}) as Record<string, unknown>;
  const current = Object.fromEntries(TACTIC_KEYS.map((k) => [k, clamp01(raw[k], BALANCED[k])])) as unknown as Tactics;
  const opponent = OPPONENT_STYLES.find((s) => s.id === body.opponentId) ?? OPPONENT_STYLES[0];
  const score = (body.score ?? {}) as Record<string, unknown>;

  try {
    const result = await askCoach(instruction, {
      current,
      opponent: { name: opponent.name, desc: opponent.desc },
      minute: Math.max(0, Math.min(40, Math.round(Number(body.minute) || 0))),
      score: { us: Math.max(0, Number(score.us) || 0), them: Math.max(0, Number(score.them) || 0) },
    });
    return Response.json(result);
  } catch (err) {
    console.error(err);
    const msg = err instanceof LLMError ? err.message : "Asisten pelatih sedang error. Coba lagi sebentar.";
    return Response.json({ error: msg }, { status: 502 });
  }
}
