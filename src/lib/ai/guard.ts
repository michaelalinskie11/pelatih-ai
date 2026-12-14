// Penjaga jalur AI untuk versi online: menolak pemanggil dari situs lain, membatasi ukuran
// permintaan, dan menjatah pemakaian AI agar kuota gratis tidak dihabiskan satu orang.
//
// Jatah yang habis BUKAN error: rute mendapat `null` dan memakai jawaban buatan kode.
//
// Hitungannya di memori server. Di hosting serverless tiap instance menghitung sendiri, jadi ini
// rem, bukan pagar mutlak. Pagar sebenarnya adalah kuota gratis penyedia AI itu sendiri.

import { getProvider, type LLMProvider } from "./index";

const MAX_BODY = 16_000;
const PER_MINUTE = 15;
const PER_DAY = 150;
const DAY = 86_400_000;

interface Usage {
  minute: number;
  inMinute: number;
  day: number;
  inDay: number;
}

const visitors = new Map<string, Usage>();
const everyone = { day: 0, used: 0 };

/** Catat satu pemakaian. false = jatah pengunjung ini atau jatah harian seluruh situs sudah habis. */
export function spend(visitor: string, now = Date.now(), dailyTotal = Number(process.env.AI_DAILY_LIMIT) || 800): boolean {
  const minute = Math.floor(now / 60_000);
  const day = Math.floor(now / DAY);
  if (everyone.day !== day) {
    everyone.day = day;
    everyone.used = 0;
    visitors.clear(); // juga mencegah memori terus membesar
  }
  const u = visitors.get(visitor) ?? { minute, inMinute: 0, day, inDay: 0 };
  if (u.minute !== minute) {
    u.minute = minute;
    u.inMinute = 0;
  }
  if (u.inMinute >= PER_MINUTE || u.inDay >= PER_DAY || everyone.used >= dailyTotal) return false;
  u.inMinute++;
  u.inDay++;
  everyone.used++;
  visitors.set(visitor, u);
  return true;
}

/** Permintaan dari halaman situs lain ditolak, agar kuota AI tidak dipakai menumpang. */
export function fromOtherSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch {
    return true;
  }
}

type Guarded = { body: Record<string, unknown>; provider: LLMProvider | null } | { refused: Response };

/** Baca & periksa permintaan. provider = null berarti AI tidak dipakai: jawab dengan kode. */
export async function guard(request: Request): Promise<Guarded> {
  const refuse = (error: string, status: number) => ({ refused: Response.json({ error }, { status }) });
  if (fromOtherSite(request)) return refuse("Permintaan dari situs lain tidak diizinkan.", 403);
  const text = await request.text();
  if (text.length > MAX_BODY) return refuse("Permintaan terlalu besar.", 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return refuse("Body bukan JSON yang valid.", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return refuse("Body harus berupa objek JSON.", 400);

  let provider: LLMProvider | null = null;
  try {
    provider = getProvider();
  } catch (err) {
    // Salah pengaturan (misalnya kunci belum diisi): cukup dicatat, permainan tetap jalan.
    console.error("AI tidak aktif:", err instanceof Error ? err.message : err);
  }
  // AI lokal tidak punya kuota yang perlu dijaga.
  if (provider && !provider.label.startsWith("ollama/")) {
    const visitor = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "tanpa-alamat";
    if (!spend(visitor)) provider = null;
  }
  return { body: body as Record<string, unknown>, provider };
}
