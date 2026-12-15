"use client";

// Panel time-out: hitung mundur 60 detik, temuan asisten, dan tiga rencana untuk dipilih.

import { useEffect, useState } from "react";
import { levelOf, TACTIC_INFO, TACTIC_KEYS } from "@/coach/tactics";
import type { Plan, TimeoutAdvice } from "@/coach/timeout";
import type { Tactics } from "@/sim/types";

export const TIMEOUT_LENGTH = 60;

const TONE = { bahaya: "#ff4d6a", baik: "#5df2a0", netral: "#8fd8ff" };

export default function TimeoutPanel({ advice, current, elapsed, onHover, onPick }: { advice: TimeoutAdvice; current: Tactics; elapsed: number; onHover: (p: Plan | null) => void; onPick: (p: Plan | null) => void }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const left = Math.max(0, Math.ceil(TIMEOUT_LENGTH - elapsed));
  useEffect(() => {
    onHover(advice.plans[0]);
  }, [advice, onHover]);
  const pick = (p: Plan | null) => {
    if (chosen) return;
    setChosen(p?.id ?? "tetap");
    onPick(p);
  };
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-end md:flex-row md:items-stretch md:justify-start">
      <div className="pointer-events-auto animate-slide-in m-2 flex max-h-[62vh] flex-col overflow-y-auto border border-[#3fe8ff]/40 bg-[#020a14]/88 shadow-[0_0_40px_rgba(63,232,255,0.18)] backdrop-blur-md md:m-5 md:max-h-none md:w-[420px]">
        <div className="flex items-center justify-between border-b border-[#3fe8ff]/30 px-5 py-3">
          <div>
            <div className="font-display text-xs font-bold uppercase tracking-[0.3em] text-[#3fe8ff]">Papan taktik</div>
            <div className="font-display text-4xl font-extrabold uppercase leading-none">Time-out</div>
          </div>
          <div className="relative grid h-14 w-14 place-items-center" aria-label={`Sisa ${left} detik`}>
            <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90">
              <circle cx="20" cy="20" r="17" fill="none" stroke="rgba(63,232,255,0.2)" strokeWidth="3" />
              <circle cx="20" cy="20" r="17" fill="none" stroke="#3fe8ff" strokeWidth="3" strokeDasharray={`${(left / TIMEOUT_LENGTH) * 106.8} 107`} />
            </svg>
            <span className="font-display text-xl font-bold tabular-nums">{left}</span>
          </div>
        </div>
        <div className="px-5 py-3">
          <div className="font-display text-xs font-bold uppercase tracking-[0.25em] text-muted">Analisis asisten</div>
          <ul className="mt-2 space-y-1.5">
            {advice.findings.map((f) => (
              <li key={f.text} className="flex gap-2 text-sm leading-snug">
                <span className="mt-1.5 h-2 w-2 shrink-0 rotate-45" style={{ background: TONE[f.tone], boxShadow: `0 0 8px ${TONE[f.tone]}` }} />
                {f.text}
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-2 px-3 pb-3">
          {advice.plans.map((p, i) => {
            const changes = TACTIC_KEYS.filter((k) => Math.abs(p.tactics[k] - current[k]) > 0.05);
            return (
              <button
                key={p.id}
                onMouseEnter={() => onHover(p)}
                onFocus={() => onHover(p)}
                onClick={() => pick(p)}
                disabled={!!chosen}
                className={`group block w-full border px-4 py-3 text-left transition disabled:cursor-default ${chosen === p.id ? "border-[#3fe8ff] bg-[#3fe8ff]/20" : "border-[#3fe8ff]/25 bg-[#3fe8ff]/5 hover:border-[#3fe8ff] hover:bg-[#3fe8ff]/12"} ${chosen && chosen !== p.id ? "opacity-40" : ""}`}
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-sm font-bold text-[#3fe8ff]">{i + 1}</span>
                  <span className="font-display text-xl font-bold uppercase leading-tight">{p.title}</span>
                </div>
                <p className="mt-1 text-sm leading-snug text-paper/75">{p.why}</p>
                {changes.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {changes.map((k) => (
                      <span key={k} className="border border-[#3fe8ff]/40 px-1.5 py-0.5 text-[11px] text-[#bdf6ff]">
                        {TACTIC_INFO[k].label}: {levelOf(current[k])} → <b>{levelOf(p.tactics[k])}</b>
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
          <button onClick={() => pick(null)} disabled={!!chosen} className="font-display w-full py-2 text-sm font-semibold uppercase tracking-wide text-muted hover:text-paper disabled:opacity-40">
            Lanjutkan tanpa perubahan
          </button>
        </div>
      </div>
    </div>
  );
}
