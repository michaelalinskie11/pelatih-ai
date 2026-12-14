"use client";

import { useEffect, useRef, useState } from "react";
import { levelOf, TACTIC_INFO, TACTIC_KEYS, type TacticKey } from "@/coach/tactics";
import type { Tactics } from "@/sim/types";

export interface CoachMessage {
  id: number;
  from: "pelatih" | "asisten";
  text: string;
  changes?: { key: TacticKey; from: number; to: number }[];
}

const QUICK: [string, string][] = [
  ["Tekan", "Tekan habis-habisan, rebut bola secepatnya!"],
  ["Bertahan", "Amankan hasil, bertahan rapat"],
  ["Sayap", "Serang lewat sayap"],
  ["Sabar", "Main sabar, kuasai bola"],
  ["Serangan balik", "Serangan balik cepat!"],
  ["Ganti yang capek", "Ganti pemain yang paling capek"],
];

function TacticBar({ k, value, accent }: { k: TacticKey; value: number; accent: string }) {
  const info = TACTIC_INFO[k];
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="font-display text-sm font-semibold uppercase tracking-wide">{info.label}</span>
        <span className="text-xs text-muted">{levelOf(value)}</span>
      </div>
      <div className="mt-1 h-1.5 bg-line">
        <div className="h-1.5 transition-all duration-700" style={{ width: `${value * 100}%`, background: accent }} />
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] uppercase tracking-wider text-muted">
        <span>{info.low}</span>
        <span>{info.high}</span>
      </div>
    </div>
  );
}

interface Props {
  teamName: string;
  accent: string;
  tactics: Tactics;
  messages: CoachMessage[];
  loading: boolean;
  error: string | null;
  disabled: boolean;
  /** Tim ini belajar sendiri dan tidak mengenal instruksi taktik; hanya pergantian pemain yang berlaku. */
  selfTaught?: boolean;
  onSend: (text: string) => Promise<boolean>;
}

export default function CoachPanel({ teamName, accent, tactics, messages, loading, error, disabled, selfTaught = false, onSend }: Props) {
  const [input, setInput] = useState("");
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Bukan scrollIntoView: itu ikut menggeser seluruh layar laga.
    const box = logEnd.current?.parentElement;
    box?.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [messages.length, loading]);

  async function send(text: string) {
    const t = text.trim();
    if (!t || loading || disabled) return;
    setInput("");
    const ok = await onSend(t);
    if (!ok) setInput(t);
  }

  return (
    <div className="glass flex h-full flex-col">
      <div className="border-b border-line">
        <div className="flex items-stretch">
          <div className="font-display bg-signal px-3 py-1.5 text-xs font-bold uppercase tracking-[0.2em] text-ink">Asisten pelatih</div>
          <div className="font-display flex items-center px-3 text-sm font-semibold uppercase tracking-wide text-muted">{teamName}</div>
        </div>
        {selfTaught ? (
          <p className="px-4 py-3 text-sm leading-relaxed">Tim ini bermain dengan otak hasil belajar sendiri. Instruksi taktik tidak berpengaruh, tetapi kamu tetap bisa mengganti pemain.</p>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 px-4 py-3">
            {TACTIC_KEYS.map((k) => (
              <TacticBar key={k} k={k} value={tactics[k]} accent={accent} />
            ))}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-3 py-3 text-sm">
        {messages.length === 0 && (
          <p className="text-muted">Ketik {!selfTaught && <>instruksi seperti &quot;lawan mulai capek, tekan sekarang&quot; atau </>}&quot;ganti nomor 9 dengan 7&quot;.</p>
        )}
        {messages.map((m) => {
          const mine = m.from === "pelatih";
          return (
            <div key={m.id} className={`flex items-end gap-3 ${mine ? "justify-end" : ""}`}>
              <div className={`bubble animate-bubble max-w-[82%] ${mine ? "bubble-right bg-[#ffe45c]" : "bubble-left"}`} style={{ transformOrigin: mine ? "right bottom" : "left bottom", ...(mine ? { background: "#ffe45c" } : {}) }}>
                <span className={mine ? "font-comic text-lg leading-tight" : "font-medium leading-snug"}>{m.text}</span>
                {m.changes && m.changes.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {m.changes.map((c) => (
                      <span key={c.key} className="border-2 border-ink px-1.5 text-[11px] font-semibold" style={{ background: c.to > c.from ? "#c9f2c7" : "#ffd9c9" }}>
                        {TACTIC_INFO[c.key].label}: {levelOf(c.from)} → {levelOf(c.to)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {mine && (
                // eslint-disable-next-line @next/next/no-img-element -- potret kecil statis
                <img src="/komik/wajah.webp" alt="" width={44} height={44} className="animate-bubble h-11 w-11 shrink-0 border-[2.5px] border-[#0b0d14]" />
              )}
            </div>
          );
        })}
        {loading && (
          <div className="bubble bubble-left animate-bubble inline-flex gap-1.5 py-3" role="status" aria-label="Asisten mengatur taktik...">
            <span className="sr-only">Asisten mengatur taktik...</span>
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-ink" style={{ animationDelay: `${i * 130}ms` }} />
            ))}
          </div>
        )}
        <div ref={logEnd} />
      </div>

      {error && <div className="mx-3 mb-2 border-l-2 border-live bg-ink px-3 py-2 text-xs">{error}</div>}

      <div className="flex flex-wrap gap-1 px-3">
        {QUICK.filter(([label]) => !selfTaught || label.startsWith("Ganti")).map(([label, text]) => (
          <button
            key={label}
            onClick={() => send(text)}
            disabled={loading || disabled}
            title={text}
            className="font-display border border-line px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted hover:border-muted hover:text-paper disabled:opacity-40"
          >
            {label}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex gap-2 p-3"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={200}
          disabled={loading || disabled}
          placeholder={disabled ? "Pertandingan selesai" : "Instruksi untuk tim..."}
          className="min-w-0 flex-1 border border-line bg-ink px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-signal"
        />
        <button disabled={loading || disabled || !input.trim()} className="font-display bg-signal px-4 text-sm font-bold uppercase text-ink disabled:opacity-40">
          Kirim
        </button>
      </form>
    </div>
  );
}
