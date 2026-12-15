"use client";

// Grafis upacara masuk lapangan: judul siaran, susunan pemain kedua tim, dan tombol lewati.

import { useEffect } from "react";
import Crest from "@/components/Crest";
import type { MatchInfo } from "@/game/matchInfo";
import { playerFromSimId } from "@/game/matchInfo";
import type { TeamId } from "@/sim/types";
import { CEREMONY } from "./ceremony";
import type { HudData } from "./MatchScene";

const KEY = "pelatih-ai:upacara";

/** Apakah pemain memilih untuk selalu melewati upacara. */
export function ceremonyWanted(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== "lewati";
  } catch {
    return true;
  }
}

function Lineup({ info, hud, team, at }: { info: MatchInfo; hud: HudData; team: TeamId; at: "left" | "right" }) {
  const players = hud.onField.filter((p) => p.team === team);
  return (
    <div className={`animate-slide-in flex w-[min(44vw,300px)] flex-col ${at === "right" ? "items-end text-right" : ""}`} style={{ animationDelay: at === "right" ? "0.25s" : "0s" }}>
      <div className={`flex items-center gap-3 ${at === "right" ? "flex-row-reverse" : ""}`}>
        <Crest teamId={info[team].team.id} size={54} />
        <div className="font-display text-2xl font-extrabold uppercase leading-none md:text-3xl">{info[team].name}</div>
      </div>
      <div className="mt-2 h-1 w-full" style={{ background: info[team].shirt }} />
      <ol className="mt-1 w-full">
        {players.map((p, i) => (
          <li key={p.id} className={`animate-slide-in flex items-center gap-2 border-b border-white/10 bg-ink/75 px-2 py-1 ${at === "right" ? "flex-row-reverse" : ""}`} style={{ animationDelay: `${0.35 + i * 0.12}s` }}>
            <span className="font-display w-7 text-center text-lg font-bold" style={{ color: info[team].shirt === "#1f1f1f" ? "#fff" : undefined }}>
              {p.number}
            </span>
            <span className="truncate text-sm font-semibold md:text-base">{playerFromSimId(info, p.id)?.name ?? p.name}</span>
            <span className="text-xs uppercase text-muted">{p.role === "GK" ? "kiper" : ""}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function CeremonyOverlay({ info, hud, stadium, onSkip }: { info: MatchInfo; hud: HudData; stadium: string; onSkip: (always: boolean) => void }) {
  const t = hud.ceremony ?? 0;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (["Escape", "Enter", "Space"].includes(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        onSkip(false);
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onSkip]);
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {/* Bingkai sinematik */}
      <div className="absolute inset-x-0 top-0 h-[7vh] bg-black/85" />
      <div className="absolute inset-x-0 bottom-0 h-[7vh] bg-black/85" />
      {t < CEREMONY.walk - 1.5 && (
        <div className="animate-slide-in absolute left-4 top-[9vh] md:left-8">
          <div className="font-display bg-signal px-3 py-1 text-sm font-bold uppercase tracking-[0.25em] text-ink">Langsung dari {stadium}</div>
          <div className="font-display mt-2 text-4xl font-extrabold uppercase leading-none drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)] md:text-6xl">
            {info.home.name}
            <span className="mx-3 text-signal">vs</span>
            {info.away.name}
          </div>
        </div>
      )}
      {t >= CEREMONY.walk - 1.5 && t < CEREMONY.lineup + 0.6 && (
        <div className="absolute inset-x-3 top-[9vh] flex justify-between md:inset-x-8">
          <Lineup info={info} hud={hud} team="home" at="left" />
          <Lineup info={info} hud={hud} team="away" at="right" />
        </div>
      )}
      <div className="pointer-events-auto absolute bottom-[calc(7vh+12px)] right-3 flex items-stretch shadow-[0_8px_24px_rgba(0,0,0,0.5)] md:right-8">
        <button onClick={() => onSkip(true)} className="font-display bg-ink/90 px-3 py-2 text-sm font-semibold uppercase text-muted hover:text-paper">
          Selalu lewati
        </button>
        <button onClick={() => onSkip(false)} autoFocus className="font-display cut-left bg-signal py-2 pl-5 pr-4 text-lg font-bold uppercase text-ink hover:brightness-110">
          Lewati ▸
        </button>
      </div>
      <div className="absolute bottom-[7vh] left-0 h-1 bg-signal/80" style={{ width: `${(t / CEREMONY.end) * 100}%` }} />
    </div>
  );
}

/** Simpan pilihan "selalu lewati". */
export function rememberSkip() {
  try {
    window.localStorage.setItem(KEY, "lewati");
  } catch {
    // tidak tersimpan: upacara mungkin tampil lagi lain kali
  }
}
