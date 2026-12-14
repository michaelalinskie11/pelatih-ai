import { THINKING_ROOM } from "./index";
import { ChatMessage, ChatOptions, LLMError, LLMProvider } from "./types";

// Google Gemini API (punya free tier). Formatnya berbeda dari OpenAI,
// jadi pesan diterjemahkan dulu ke format Gemini.
export class GeminiProvider implements LLMProvider {
  readonly label: string;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
  ) {
    this.label = `gemini/${model}`;
  }

  async chat(messages: ChatMessage[], options: ChatOptions = {}): Promise<string> {
    const system = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents,
          generationConfig: {
            temperature: options.temperature ?? 0.8,
            ...(options.maxTokens ? { maxOutputTokens: options.maxTokens + THINKING_ROOM } : {}),
            ...(options.json ? { responseMimeType: "application/json" } : {}),
          },
        }),
        signal: AbortSignal.timeout(20_000),
      },
    );

    if (!res.ok) {
      throw new LLMError(`HTTP ${res.status}: ${await res.text()}`, this.label);
    }
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  }
}
