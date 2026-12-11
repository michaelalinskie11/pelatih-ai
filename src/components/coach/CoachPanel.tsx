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
  ["🔥", "Tekan habis-habisan, rebut bola secepatnya!"],
  ["🛡️", "Amankan hasil, bertahan rapat"],
  ["↔️", "Serang lewat sayap"],
  ["🎯", "Main sabar, kuasai bola"],
  ["⚡", "Serangan balik cepat!"],
  ["😮‍💨", "Kurangi pressing, pemain mulai capek"],
];

const panel = "rounded-2xl border border-white/10 bg-slate-950/80 text-white shadow-xl backdrop-blur";

function TacticBar({ k, value }: { k: TacticKey; value: number }) {
  const info = TACTIC_INFO[k];
  return (
    <div>
      <div className="flex justify-between text-xs">
        <span className="font-semibold">{info.label}</span>
        <span className="text-white/60">{levelOf(value)}</span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-white/10">
        <div className="h-2 rounded-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all duration-700" style={{ width: `${value * 100}%` }} />
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] uppercase tracking-wide text-white/40">
        <span>{info.low}</span>
        <span>{info.high}</span>
      </div>
    </div>
  );
}

interface Props {
  tactics: Tactics;
  messages: CoachMessage[];
  loading: boolean;
  error: string | null;
  disabled: boolean;
  onSend: (text: string) => Promise<boolean>;
}

export default function CoachPanel({ tactics, messages, loading, error, disabled, onSend }: Props) {
  const [input, setInput] = useState("");
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, loading]);

  async function send(text: string) {
    const t = text.trim();
    if (!t || loading || disabled) return;
    setInput("");
    const ok = await onSend(t);
    if (!ok) setInput(t);
  }

  return (
    <div className={`${panel} flex h-full flex-col`}>
      <div className="border-b border-white/10 p-4">
        <div className="flex items-center gap-2">
          <span className="text-2xl">🧠</span>
          <div>
            <div className="font-bold">Asisten Pelatih</div>
            <div className="text-xs text-white/50">Taktik Garuda FC · ketik instruksimu</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
          {TACTIC_KEYS.map((k) => (
            <TacticBar key={k} k={k} value={tactics[k]} />
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-sm">
        {messages.length === 0 && (
          <p className="text-white/40">
            Contoh: &quot;Lawan capek, tekan mereka sekarang!&quot; atau &quot;Kita unggul, amankan hasil.&quot;
          </p>
        )}
        {messages.map((m) => (
          <div key={m.id} className={m.from === "pelatih" ? "flex justify-end" : ""}>
            <div
              className={`max-w-[90%] rounded-xl px-3 py-2 ${
                m.from === "pelatih" ? "rounded-br-sm bg-emerald-600" : "rounded-bl-sm bg-white/10"
              }`}
            >
              {m.text}
              {m.changes && m.changes.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {m.changes.map((c) => (
                    <span key={c.key} className="rounded-md bg-black/30 px-1.5 py-0.5 text-[11px]">
                      {TACTIC_INFO[c.key].label}: {levelOf(c.from)} → <b>{levelOf(c.to)}</b>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && <div className="animate-pulse text-white/50">Asisten sedang mengatur taktik...</div>}
        <div ref={logEnd} />
      </div>

      {error && <div className="mx-3 mb-2 rounded-lg bg-rose-500/20 px-3 py-2 text-xs text-rose-200">⚠️ {error}</div>}

      <div className="flex flex-wrap gap-1.5 px-3">
        {QUICK.map(([emoji, text]) => (
          <button
            key={text}
            onClick={() => send(text)}
            disabled={loading || disabled}
            title={text}
            className="rounded-lg bg-white/10 px-2 py-1 text-xs hover:bg-white/20 disabled:opacity-40"
          >
            {emoji} {text.split(",")[0].replace("!", "")}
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
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-emerald-400"
        />
        <button
          disabled={loading || disabled || !input.trim()}
          className="rounded-xl bg-emerald-500 px-4 text-sm font-bold hover:bg-emerald-400 disabled:opacity-40"
        >
          Kirim
        </button>
      </form>
    </div>
  );
}
