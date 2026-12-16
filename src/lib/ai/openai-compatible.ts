import { THINKING_ROOM } from "./index";
import { ChatMessage, ChatOptions, LLMError, LLMProvider } from "./types";

/** Paling lama menunggu sekian detik saat kuota per menit penuh (batas tunggu asisten 8 detik). */
const MAX_RETRY_WAIT = 3;

// Banyak layanan memakai format API yang sama dengan OpenAI,
// termasuk Groq dan OpenRouter. Satu kelas ini melayani semuanya.
export class OpenAICompatibleProvider implements LLMProvider {
  readonly label: string;

  constructor(
    private readonly name: string,
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly model: string,
  ) {
    this.label = `${name}/${model}`;
  }

  async chat(messages: ChatMessage[], options: ChatOptions = {}): Promise<string> {
    let res = await this.post(messages, options);
    // Kuota per menit penuh: layanan memberi tahu kapan boleh mencoba lagi. Tunggu jika sebentar saja;
    // jika lama (misalnya kuota harian habis), menyerah agar asisten langsung memakai kode.
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after"));
      if (Number.isFinite(wait) && wait > 0 && wait <= MAX_RETRY_WAIT) {
        await new Promise((r) => setTimeout(r, wait * 1000));
        res = await this.post(messages, options);
      }
    }

    if (!res.ok) {
      throw new LLMError(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`, this.label);
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return data.choices?.[0]?.message?.content ?? "";
  }

  private post(messages: ChatMessage[], options: ChatOptions) {
    return fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: options.temperature ?? 0.8,
        ...(options.maxTokens ? { max_tokens: options.maxTokens + THINKING_ROOM } : {}),
        ...(this.model.includes("gpt-oss") ? { reasoning_effort: "low" } : {}),
        ...(options.json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(20_000),
    });
  }
}
