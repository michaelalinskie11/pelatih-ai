"use client";

import { DISPLAY_MINUTES, MATCH_DURATION } from "@/sim/constants";
import type { MatchEvent, TeamId } from "@/sim/types";
import type { CameraMode, Controls, HudData } from "./MatchScene";
import { TEAMS } from "./teams";

const panel = "rounded-2xl border border-white/10 bg-slate-950/75 text-white shadow-xl backdrop-blur";

function playerLabel(id: string) {
  const [team, num] = id.split("-") as [TeamId, string];
  return `#${num} ${TEAMS[team]?.name ?? ""}`;
}

function eventText(e: MatchEvent): string {
  const team = TEAMS[e.team].name;
  switch (e.type) {
    case "goal":
      return e.other === "own-goal" ? `⚽ Gol bunuh diri! Untung untuk ${team}` : `⚽ GOL! ${playerLabel(e.player)}`;
    case "shot":
      return `🎯 Tembakan ${playerLabel(e.player)}`;
    case "save":
      return `🧤 Penyelamatan kiper ${team}`;
    case "steal":
      return `🦶 ${playerLabel(e.player)} merebut bola`;
    case "kickoff":
      return `▶️ Kickoff ${team}`;
    default:
      return "";
  }
}

const minute = (t: number) => Math.min(DISPLAY_MINUTES, Math.floor((t / MATCH_DURATION) * DISPLAY_MINUTES));

function TeamBadge({ team }: { team: TeamId }) {
  const info = TEAMS[team];
  return (
    <div className="flex items-center gap-2">
      <span className="h-6 w-6 rounded-md border-2 border-white/80" style={{ background: info.primary }} />
      <span className="font-bold tracking-wide">{info.short}</span>
    </div>
  );
}

function StatRow({ label, home, away, pct }: { label: string; home: number | string; away: number | string; pct?: number }) {
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="font-bold">{home}</span>
        <span className="text-white/60">{label}</span>
        <span className="font-bold">{away}</span>
      </div>
      {pct !== undefined && (
        <div className="mt-1 flex h-1.5 overflow-hidden rounded-full">
          <div style={{ width: `${pct}%`, background: TEAMS.home.primary }} />
          <div style={{ width: `${100 - pct}%`, background: TEAMS.away.primary }} />
        </div>
      )}
    </div>
  );
}

interface Props {
  hud: HudData | null;
  controls: Controls;
  setControls: (c: Controls) => void;
  onNewMatch: () => void;
  showStats: boolean;
  setShowStats: (v: boolean) => void;
}

export default function Hud({ hud, controls, setControls, onNewMatch, showStats, setShowStats }: Props) {
  if (!hud) return null;
  const { stats } = hud;
  const totalPoss = stats.home.possession + stats.away.possession || 1;
  const possHome = Math.round((stats.home.possession / totalPoss) * 100);
  const lastGoal = [...hud.feed].reverse().find((e) => e.type === "goal");

  const camButtons: [CameraMode, string][] = [
    ["tv", "📺 TV"],
    ["atas", "🗺️ Atas"],
    ["bebas", "🎥 Bebas"],
  ];

  return (
    <>
      {/* Papan skor */}
      <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
        <div className={`${panel} flex items-center gap-4 px-5 py-2.5`}>
          <TeamBadge team="home" />
          <div className="rounded-lg bg-white px-3 py-0.5 font-mono text-2xl font-black text-slate-900">
            {hud.score.home} - {hud.score.away}
          </div>
          <TeamBadge team="away" />
          <div className="ml-1 rounded-md bg-emerald-500/90 px-2 py-0.5 font-mono text-sm font-bold">
            {hud.phase === "fulltime" ? "FT" : `${minute(hud.t)}'`}
          </div>
        </div>
      </div>

      {/* Banner gol / selesai */}
      {hud.phase === "goal" && lastGoal && (
        <div className="pointer-events-none absolute inset-x-0 top-28 flex justify-center">
          <div
            className="animate-bounce rounded-3xl px-10 py-4 text-5xl font-black italic tracking-wider text-white shadow-2xl"
            style={{ background: TEAMS[lastGoal.team].primary }}
          >
            GOOOL! ⚽
          </div>
        </div>
      )}
      {hud.phase === "fulltime" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40">
          <div className={`${panel} p-8 text-center`}>
            <div className="text-sm uppercase tracking-widest text-white/60">Pertandingan selesai</div>
            <div className="mt-2 text-4xl font-black">
              {TEAMS.home.name} {hud.score.home} - {hud.score.away} {TEAMS.away.name}
            </div>
            <button onClick={onNewMatch} className="mt-6 rounded-xl bg-emerald-500 px-6 py-3 font-bold hover:bg-emerald-400">
              ⚽ Pertandingan Baru
            </button>
          </div>
        </div>
      )}

      {/* Kejadian terbaru */}
      <div className="pointer-events-none absolute left-4 top-4 w-64 space-y-1.5">
        {hud.feed
          .filter((e) => e.type !== "kickoff")
          .slice(-5)
          .map((e) => (
            <div
              key={`${e.t}-${e.type}-${e.player}`}
              className={`${panel} border-l-4 px-3 py-1.5 text-sm`}
              style={{ borderLeftColor: TEAMS[e.team].primary }}
            >
              <span className="mr-1.5 font-mono text-xs text-white/50">{minute(e.t)}&apos;</span>
              {eventText(e)}
            </div>
          ))}
      </div>

      {/* Statistik */}
      {showStats && (
        <div className={`${panel} absolute right-4 top-4 w-64 space-y-3 p-4`}>
          <div className="flex justify-between text-xs font-bold uppercase tracking-wider text-white/60">
            <span>{TEAMS.home.short}</span>
            <span>Statistik</span>
            <span>{TEAMS.away.short}</span>
          </div>
          <StatRow label="Penguasaan" home={`${possHome}%`} away={`${100 - possHome}%`} pct={possHome} />
          <StatRow label="Tembakan" home={stats.home.shots} away={stats.away.shots} />
          <StatRow label="Umpan" home={stats.home.passes} away={stats.away.passes} />
          <StatRow label="Rebutan" home={stats.home.steals} away={stats.away.steals} />
          <StatRow label="Penyelamatan" home={stats.home.saves} away={stats.away.saves} />
        </div>
      )}

      {/* Kontrol */}
      <div className="absolute inset-x-0 bottom-4 flex justify-center">
        <div className={`${panel} flex flex-wrap items-center gap-2 p-2 text-sm`}>
          <button
            onClick={() => setControls({ ...controls, paused: !controls.paused })}
            className="w-24 rounded-xl bg-white/10 px-3 py-2 font-bold hover:bg-white/20"
          >
            {controls.paused ? "▶ Main" : "⏸ Jeda"}
          </button>
          <div className="flex overflow-hidden rounded-xl bg-white/10">
            {[1, 2, 4].map((sp) => (
              <button
                key={sp}
                onClick={() => setControls({ ...controls, speed: sp })}
                className={`px-3 py-2 font-bold ${controls.speed === sp ? "bg-emerald-500" : "hover:bg-white/20"}`}
              >
                {sp}x
              </button>
            ))}
          </div>
          <div className="flex overflow-hidden rounded-xl bg-white/10">
            {camButtons.map(([mode, label]) => (
              <button
                key={mode}
                onClick={() => setControls({ ...controls, camera: mode })}
                className={`px-3 py-2 ${controls.camera === mode ? "bg-sky-500 font-bold" : "hover:bg-white/20"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button onClick={() => setShowStats(!showStats)} className="rounded-xl bg-white/10 px-3 py-2 hover:bg-white/20">
            📊 Statistik
          </button>
          <button onClick={onNewMatch} className="rounded-xl bg-white/10 px-3 py-2 hover:bg-white/20">
            🔄 Laga Baru
          </button>
        </div>
      </div>
    </>
  );
}
