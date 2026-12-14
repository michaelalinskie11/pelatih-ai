import { askCoach, MAX_INSTRUCTION } from "@/coach/coach";
import { BALANCED, opponentStyle, TACTIC_KEYS } from "@/coach/tactics";
import { guard } from "@/lib/ai/guard";
import { TEAMS } from "@/game/teams";
import type { Tactics } from "@/sim/types";

const clamp01 = (n: unknown, fallback: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
};

export async function POST(request: Request) {
  const g = await guard(request);
  if ("refused" in g) return g.refused;
  const { body, provider } = g;

  const instruction = typeof body.instruction === "string" ? body.instruction.trim() : "";
  if (!instruction) return Response.json({ error: "Instruksi kosong." }, { status: 400 });
  if (instruction.length > MAX_INSTRUCTION) {
    return Response.json({ error: `Instruksi maksimal ${MAX_INSTRUCTION} karakter.` }, { status: 400 });
  }

  // Jangan percaya data dari browser begitu saja: rapikan semua angka.
  const raw = (body.current ?? {}) as Record<string, unknown>;
  const current = Object.fromEntries(TACTIC_KEYS.map((k) => [k, clamp01(raw[k], BALANCED[k])])) as unknown as Tactics;
  const opponent = opponentStyle(body.opponentId);
  const score = (body.score ?? {}) as Record<string, unknown>;
  // Nama hanya boleh dari daftar tim: teks bebas dari browser tidak ikut masuk ke prompt.
  const teamName = (id: unknown, fallback: string) => TEAMS.find((t) => t.id === id)?.name ?? fallback;

  try {
    const result = await askCoach(instruction, {
      current,
      team: teamName(body.teamId, "tim kita"),
      rival: teamName(body.rivalId, "tim lawan"),
      opponent: { name: opponent.name, desc: opponent.desc },
      minute: Math.max(0, Math.min(40, Math.round(Number(body.minute) || 0))),
      score: { us: Math.max(0, Number(score.us) || 0), them: Math.max(0, Number(score.them) || 0) },
    }, provider);
    return Response.json(result);
  } catch (err) {
    console.error(err);
    return Response.json({ error: "Asisten pelatih sedang error. Coba lagi sebentar." }, { status: 502 });
  }
}
