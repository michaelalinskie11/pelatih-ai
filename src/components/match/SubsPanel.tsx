"use client";

import type { TeamId } from "@/sim/types";

import { useState } from "react";
import type { MatchInfo } from "@/game/matchInfo";
import { overall, type PlayerProfile } from "@/game/teams";
import { POSITION_LABEL } from "../menu/MatchMenu";
import type { HudData } from "./MatchScene";

interface BenchPlayer {
  profile: PlayerProfile;
  stamina: number;
}

interface Props {
  info: MatchInfo;
  hud: HudData;
  bench: BenchPlayer[];
  /** Tim yang dilatih pemain di layar ini. */
  team: TeamId;
  onSub: (outId: string, inId: string) => void;
  onClose: () => void;
}

function StaminaBar({ value }: { value: number }) {
  const color = value > 0.6 ? "#3ccf6e" : value > 0.35 ? "#ffd21f" : "#e5312b";
  return (
    <div className="h-1.5 w-20 bg-line">
      <div className="h-1.5" style={{ width: `${Math.round(value * 100)}%`, background: color }} />
    </div>
  );
}

/** Pergantian pemain: pilih pemain di lapangan yang keluar, lalu pemain cadangan yang masuk. */
export default function SubsPanel({ info, hud, bench, team, onSub, onClose }: Props) {
  const [outId, setOutId] = useState<string | null>(null);
  const onField = hud.onField.filter((p) => p.team === team);
  const outPlayer = onField.find((p) => p.id === outId);

  return (
    <div className="absolute bottom-24 left-5 w-[min(560px,calc(100vw-2.5rem))] border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line">
        <div className="font-display bg-signal px-4 py-2 text-sm font-bold uppercase tracking-[0.2em] text-ink">Pergantian pemain</div>
        <button onClick={onClose} className="font-display px-4 text-sm font-semibold uppercase text-muted hover:text-paper">
          Tutup
        </button>
      </div>
      <div className="grid grid-cols-2 divide-x divide-line">
        <div>
          <div className="px-4 pt-3 text-xs uppercase tracking-wider text-muted">1. Pilih yang keluar</div>
          {onField.map((p) => (
            <button
              key={p.id}
              onClick={() => setOutId(p.id)}
              className={`flex w-full items-center gap-3 px-4 py-2 text-left ${outId === p.id ? "bg-panel-2" : "hover:bg-panel-2/60"}`}
            >
              <span className={`font-display w-8 text-center text-lg font-bold ${outId === p.id ? "bg-live text-white" : "text-muted"}`}>{p.number}</span>
              <span className="flex-1 truncate text-sm font-semibold">{p.name}</span>
              <StaminaBar value={p.stamina} />
            </button>
          ))}
        </div>
        <div>
          <div className="px-4 pt-3 text-xs uppercase tracking-wider text-muted">2. Pilih yang masuk</div>
          {bench.length === 0 && <div className="px-4 py-2 text-sm text-muted">Tidak ada pemain cadangan.</div>}
          {bench.map(({ profile, stamina }) => {
            const keeperMismatch = outPlayer && (outPlayer.role === "GK") !== (profile.position === "GK");
            return (
              <button
                key={profile.id}
                disabled={!outPlayer}
                onClick={() => {
                  if (!outId) return;
                  onSub(outId, profile.id);
                  setOutId(null);
                }}
                className="flex w-full items-center gap-3 px-4 py-2 text-left enabled:hover:bg-panel-2 disabled:opacity-40"
                title={keeperMismatch ? "Posisi berbeda: pemain ini akan bermain di posisi pemain yang keluar" : undefined}
              >
                <span className="font-display w-8 text-center text-lg font-bold text-muted">{profile.number}</span>
                <span className="flex-1 truncate text-sm font-semibold">
                  {profile.name}
                  <span className="ml-2 text-xs text-muted">
                    {POSITION_LABEL[profile.position]} · {overall(profile)}
                  </span>
                </span>
                <StaminaBar value={stamina} />
              </button>
            );
          })}
        </div>
      </div>
      <div className="border-t border-line px-4 py-2 text-xs text-muted">
        Bisa juga lewat Asisten Pelatih, misalnya &quot;ganti nomor 9 dengan 7&quot; atau &quot;ganti yang paling capek&quot;. Tim {info[team].short} boleh
        mengganti pemain berkali-kali (aturan futsal); stamina pemain cadangan pulih perlahan.
      </div>
    </div>
  );
}
