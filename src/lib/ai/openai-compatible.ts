import { THINKING_ROOM } from "./index";
import { ChatMessage, ChatOptions, LLMError, LLMProvider } from "./types";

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
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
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

    if (!res.ok) {
      throw new LLMError(`HTTP ${res.status}: ${await res.text()}`, this.label);
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return data.choices?.[0]?.message?.content ?? "";
  }
}
