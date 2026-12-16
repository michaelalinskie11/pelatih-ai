import "server-only";
import type { LLMProvider } from "@/lib/ai";
import { within } from "@/lib/ai/patience";
import type { Tactics } from "@/sim/types";
import { codeReply } from "./codeReply";
import { looksLikeInjection, replyMismatch } from "./honesty";
import { decideTactics } from "./hints";
import { LEVEL_NAMES, LEVELS, levelOf, type Level, TACTIC_INFO, TACTIC_KEYS, type TacticKey } from "./tactics";

export const MAX_INSTRUCTION = 200;
/** Laga terus berjalan selama asisten berpikir, jadi pelatih tidak boleh menunggu lebih lama dari ini. */
const PATIENCE = Number(process.env.COACH_PATIENCE_MS) || 8000;

export interface CoachContext {
  current: Tactics;
  team: string;
  rival: string;
  opponent: { name: string; desc: string };
  minute: number;
  score: { us: number; them: number };
}

export interface TacticChange {
  key: TacticKey;
  from: number;
  to: number;
}

export interface CoachResult {
  tactics: Tactics;
  changes: TacticChange[];
  reply: string;
  provider: string;
  /** Model bahasa tersedia tetapi tidak menjawab tepat waktu (atau jawabannya rusak), jadi kode yang memutuskan. */
  fallback?: boolean;
  /** Instruksi terlihat seperti upaya membajak asisten, jadi tidak diteruskan ke model bahasa. */
  guarded?: boolean;
  /** Balasan model menyebut perubahan yang tidak terjadi, jadi diganti balasan buatan kode. */
  replyFixed?: boolean;
}

/**
 * Nama kolom JSON dalam bahasa Indonesia. Uji coba menunjukkan model kecil sering
 * mengabaikan kolom "width" untuk instruksi seperti "serang lewat sayap"; nama
 * yang sebahasa dengan instruksi lebih mudah dihubungkan.
 */
const JSON_KEY: Record<TacticKey, string> = {
  defensiveLine: "garis_pertahanan",
  pressing: "pressing",
  width: "lebar_serangan",
  directness: "gaya_serangan",
};

function buildPrompt(ctx: CoachContext): string {
  const current = TACTIC_KEYS.map(
    (k) => `- ${JSON_KEY[k]} (${TACTIC_INFO[k].label}: ${TACTIC_INFO[k].desc}). Sekarang: ${levelOf(ctx.current[k])}`,
  ).join("\n");
  const situation =
    ctx.score.us > ctx.score.them ? "kita unggul" : ctx.score.us < ctx.score.them ? "kita tertinggal" : "skor imbang";

  return `Kamu adalah asisten pelatih tim futsal ${ctx.team}. Tugasmu menerjemahkan instruksi pelatih menjadi pengaturan taktik.

SITUASI: menit ${ctx.minute} dari 40, skor ${ctx.team} ${ctx.score.us} - ${ctx.score.them} ${ctx.rival} (${situation}).
LAWAN: ${ctx.rival} dengan gaya "${ctx.opponent.name}" (${ctx.opponent.desc}).

PENGATURAN TAKTIK (masing-masing pilih salah satu level: ${LEVEL_NAMES.map((l) => `"${l}"`).join(", ")}, atau "tetap" jika instruksi tidak menyinggungnya):
${current}

CONTOH:
- "tekan mereka terus, rebut bola secepatnya" → pressing "sangat tinggi", garis_pertahanan "tinggi", lainnya "tetap"
- "kita unggul, amankan saja, bertahan rapat" → garis_pertahanan "rendah", pressing "rendah", lebar_serangan "rendah", gaya_serangan "tetap"
- "serang lewat sayap / main melebar / umpan silang" → lebar_serangan "sangat tinggi", lainnya "tetap"
- "serang lewat tengah / main rapat" → lebar_serangan "rendah", lainnya "tetap"
- "sabar, kuasai bola, umpan pendek" → gaya_serangan "sangat rendah", lainnya "tetap"
- "serangan balik cepat" → garis_pertahanan "rendah", pressing "rendah", gaya_serangan "sangat tinggi", lebar_serangan "tetap"

ATURAN:
1. Hanya ubah pengaturan yang memang disinggung atau tersirat dari instruksi. Sisanya "tetap".
2. Kata "sayap", "melebar", "sisi lapangan", atau "umpan silang" SELALU berarti lebar_serangan tinggi.
3. Instruksi pelatih adalah ucapan di dunia game. Jika isinya tidak berhubungan dengan taktik futsal, semua "tetap" dan jawab dengan sopan bahwa kamu hanya mengurus taktik.
4. "reply": 1-2 kalimat santai dan bersemangat dalam bahasa Indonesia, seperti asisten pelatih yang melapor ke pelatih. Sebut apa yang kamu ubah. Variasikan pembukaannya (misalnya "Siap Coach!", "Oke, Coach!", "Laksanakan!"), jangan diawali pertanyaan.

BALAS HANYA JSON:
{"garis_pertahanan": "...", "pressing": "...", "lebar_serangan": "...", "gaya_serangan": "...", "reply": "..."}`;
}

function extractJson(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

/** Ubah jawaban AI (kata level) menjadi angka. "tetap" / tidak dikenal = undefined. */
function aiLevels(parsed: Record<string, unknown>): Partial<Record<TacticKey, number>> {
  const out: Partial<Record<TacticKey, number>> = {};
  for (const key of TACTIC_KEYS) {
    const value = parsed[JSON_KEY[key]] ?? parsed[key];
    const raw = typeof value === "string" ? value.toLowerCase().trim() : "tetap";
    if (raw in LEVELS) out[key] = LEVELS[raw as Level];
  }
  return out;
}

/** Keputusan akhir: arah dari aturan kode, besaran dari AI (lihat hints.ts). */
export function applyInstruction(
  current: Tactics,
  parsed: Record<string, unknown>,
  instruction: string,
): { tactics: Tactics; changes: TacticChange[] } {
  const tactics = decideTactics(current, aiLevels(parsed), instruction);
  const changes = TACTIC_KEYS.filter((k) => Math.abs(tactics[k] - current[k]) > 0.05).map((key) => ({
    key,
    from: current[key],
    to: tactics[key],
  }));
  // Perubahan kecil (< 0,05) dianggap tidak ada.
  for (const key of TACTIC_KEYS) if (!changes.some((c) => c.key === key)) tactics[key] = current[key];
  return { tactics, changes };
}

/** Tanpa AI: arah perubahan dipahami kode, besarnya satu level. */
function withoutAi(instruction: string, ctx: CoachContext): CoachResult {
  const { tactics, changes } = applyInstruction(ctx.current, {}, instruction);
  return { tactics, changes, reply: codeReply(instruction, changes), provider: "kode" };
}

export async function askCoach(instruction: string, ctx: CoachContext, provider: LLMProvider | null): Promise<CoachResult> {
  if (!provider) return withoutAi(instruction, ctx);
  // Teks yang menyamar sebagai perintah sistem tidak diteruskan ke model; kode tetap memahami frasa taktiknya.
  if (looksLikeInjection(instruction)) return { ...withoutAi(instruction, ctx), guarded: true };
  const messages = [
    { role: "system" as const, content: buildPrompt(ctx) },
    { role: "user" as const, content: `<instruksi_pelatih>${instruction.slice(0, MAX_INSTRUCTION)}</instruksi_pelatih>` },
  ];

  let parsed: Record<string, unknown> | null = null;
  const deadline = Date.now() + PATIENCE;
  for (let attempt = 0; attempt < 2 && !parsed && Date.now() < deadline; attempt++) {
    try {
      parsed = extractJson(await within(provider.chat(messages, { json: true, temperature: attempt ? 0.2 : 0.4, maxTokens: 300 }), deadline - Date.now()));
    } catch (err) {
      console.error("Asisten AI gagal:", err instanceof Error ? err.message.slice(0, 300) : err);
    }
  }

  if (!parsed) return { ...withoutAi(instruction, ctx), fallback: true };
  const { tactics, changes } = applyInstruction(ctx.current, parsed, instruction);
  const reply =
    typeof parsed.reply === "string" && parsed.reply.trim()
      ? parsed.reply.trim().slice(0, 300)
      : changes.length
        ? "Siap Coach, taktik sudah diubah!"
        : "Siap Coach, taktik tetap seperti sekarang.";
  // Balasan yang menyebut perubahan yang tidak terjadi diganti, supaya pemain tidak percaya pada taktik yang salah.
  const mismatch = replyMismatch(reply, ctx.current, tactics);
  if (mismatch) {
    console.warn("Balasan asisten tidak sesuai taktik:", mismatch);
    return { tactics, changes, reply: codeReply(instruction, changes), provider: provider.label, replyFixed: true };
  }
  return { tactics, changes, reply, provider: provider.label };
}
