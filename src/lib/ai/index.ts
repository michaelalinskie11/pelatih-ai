import "server-only";
import { GeminiProvider } from "./gemini";
import { OllamaProvider } from "./ollama";
import { OpenAICompatibleProvider } from "./openai-compatible";
import { LLMProvider } from "./types";

export * from "./types";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variabel ${name} belum diisi di file .env.local`);
  }
  return value;
}

/**
 * Memilih "otak" NPC berdasarkan AI_PROVIDER di .env.local.
 * Ganti penyedia cukup dengan mengubah satu baris itu.
 */
export function getProvider(): LLMProvider {
  const provider = (process.env.AI_PROVIDER ?? "ollama").toLowerCase();

  switch (provider) {
    case "ollama":
      return new OllamaProvider(
        process.env.OLLAMA_MODEL ?? "qwen3.5:4b",
        process.env.OLLAMA_URL ?? "http://localhost:11434",
      );
    case "gemini":
      return new GeminiProvider(
        requireEnv("GEMINI_API_KEY"),
        process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
      );
    case "groq":
      return new OpenAICompatibleProvider(
        "groq",
        "https://api.groq.com/openai/v1",
        requireEnv("GROQ_API_KEY"),
        process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile",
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
        `AI_PROVIDER "${provider}" tidak dikenal. Pilih: ollama, gemini, groq, openrouter.`,
      );
  }
}
