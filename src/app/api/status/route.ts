// Pemeriksaan konfigurasi tanpa membuka rahasia: deployment mana yang aktif dan penyedia AI mana
// yang terbaca. Nilai API key tidak pernah dikirim, hanya ada atau tidaknya.
import { connection } from "next/server";

export async function GET() {
  await connection(); // selalu dihitung saat diminta, bukan saat build
  const provider = process.env.AI_PROVIDER ?? null;
  return Response.json({
    deployment: process.env.VERCEL_ENV ?? "lokal",
    commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    aiProvider: provider,
    keys: {
      groq: !!process.env.GROQ_API_KEY,
      gemini: !!process.env.GEMINI_API_KEY,
      openrouter: !!process.env.OPENROUTER_API_KEY,
    },
    dailyLimit: Number(process.env.AI_DAILY_LIMIT) || 800,
  });
}
