import { ChatMessage, ChatOptions, LLMError, LLMProvider } from "./types";

// Model AI lokal yang berjalan di laptop lewat Ollama (gratis, tanpa batas).
export class OllamaProvider implements LLMProvider {
  readonly label: string;

  constructor(
    private readonly model: string,
    private readonly baseUrl = "http://localhost:11434",
  ) {
    this.label = `ollama/${model}`;
  }

  async chat(messages: ChatMessage[], options: ChatOptions = {}): Promise<string> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: this.model,
          messages,
          stream: false,
          // Matikan mode "berpikir panjang" agar NPC membalas cepat.
          think: false,
          ...(options.json ? { format: "json" } : {}),
          options: {
            temperature: options.temperature ?? 0.8,
            // Mencegah model kecil "tersangkut" mengulang kata yang sama.
            repeat_penalty: 1.15,
            ...(options.maxTokens ? { num_predict: options.maxTokens } : {}),
          },
        }),
      });
    } catch {
      throw new LLMError(
        `Tidak bisa terhubung ke Ollama di ${this.baseUrl}. Pastikan aplikasi Ollama sedang berjalan.`,
        this.label,
      );
    }

    if (!res.ok) {
      throw new LLMError(`HTTP ${res.status}: ${await res.text()}`, this.label);
    }
    const data = (await res.json()) as { message?: { content?: string } };
    return data.message?.content ?? "";
  }
}
