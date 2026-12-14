import { GeminiProvider } from "./gemini";
import { OllamaProvider } from "./ollama";
import { OpenAICompatibleProvider } from "./openai-compatible";
import { LLMProvider } from "./types";

export * from "./types";

/**
 * Model bernalar memakai sebagian jatah token untuk "berpikir" sebelum menjawab. Tanpa kelonggaran ini
 * jawaban pendek (90 token) bisa habis sebelum satu kata pun tertulis.
 */
export const THINKING_ROOM = 700;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variabel ${name} belum diisi di file .env.local`);
  }
  return value;
}

/**
 * Memilih "otak" NPC berdasarkan AI_PROVIDER di .env.local.
 * Ganti penyedia cukup dengan mengubah satu baris itu. null = tanpa AI, semua dijawab kode
 * (bawaan di Vercel, karena Ollama di laptop tidak bisa dijangkau dari sana).
 */
export function getProvider(): LLMProvider | null {
  const provider = (process.env.AI_PROVIDER ?? (process.env.VERCEL ? "none" : "ollama")).toLowerCase();

  switch (provider) {
    case "none":
      return null;
    case "ollama":
      return new OllamaProvider(
        process.env.OLLAMA_MODEL ?? "qwen3.5:4b",
        process.env.OLLAMA_URL ?? "http://localhost:11434",
      );
    case "gemini":
      return new GeminiProvider(
        requireEnv("GEMINI_API_KEY"),
        process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
      );
    case "groq":
      return new OpenAICompatibleProvider(
        "groq",
        "https://api.groq.com/openai/v1",
        requireEnv("GROQ_API_KEY"),
        process.env.GROQ_MODEL ?? "openai/gpt-oss-120b",
      );
    case "openrouter":
      return new OpenAICompatibleProvider(
        "openrouter",
        "https://openrouter.ai/api/v1",
        requireEnv("OPENROUTER_API_KEY"),
        requireEnv("OPENROUTER_MODEL"),
      );
    default:
      throw new Error(
        `AI_PROVIDER "${provider}" tidak dikenal. Pilih: ollama, gemini, groq, openrouter, none.`,
      );
  }
}
