// Kontrak bersama untuk semua penyedia AI.
// Game hanya bicara lewat interface ini, jadi penyedia bisa diganti
// (Ollama lokal, Gemini, Groq, OpenRouter, dll.) tanpa mengubah logika game.

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface ChatOptions {
  /** Minta model membalas dalam format JSON yang valid. */
  json?: boolean;
  /** 0 = kaku dan konsisten, 1+ = kreatif dan acak. */
  temperature?: number;
  maxTokens?: number;
}

export interface LLMProvider {
  /** Nama penyedia + model, untuk ditampilkan dan dicatat. */
  readonly label: string;
  chat(messages: ChatMessage[], options?: ChatOptions): Promise<string>;
}

export class LLMError extends Error {
  constructor(message: string, public readonly provider: string) {
    super(`[${provider}] ${message}`);
    this.name = "LLMError";
  }
}
