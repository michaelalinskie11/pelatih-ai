"use client";

import { useState } from "react";
import { createLeague, type League } from "@/game/league";
import { DURATIONS } from "@/game/setup";
import { TEAMS, teamById } from "@/game/teams";
import { SectionTitle, TeamCard } from "../menu/MatchMenu";
import TopBar from "../menu/TopBar";

const choice = (on: boolean) =>
  `font-display -ml-px border px-6 py-3 text-xl font-bold uppercase first:ml-0 ${on ? "border-signal bg-signal text-ink" : "border-line bg-panel hover:bg-panel-2"}`;

/** Memulai musim baru: pilih tim, panjang musim, dan durasi laga. */
export default function LeagueSetup({ onHome, onStart }: { onHome: () => void; onStart: (l: League) => void }) {
  const [teamId, setTeamId] = useState(TEAMS[0].id);
  const [double, setDouble] = useState(false);
  const [minutes, setMinutes] = useState(2);
  const rounds = double ? 10 : 5;
  return (
    <div className="scanlines fixed inset-0 flex flex-col overflow-hidden bg-ink">
      <TopBar onHome={onHome} />
      <main className="animate-slide-in grid min-h-0 flex-1 gap-10 overflow-y-auto px-4 py-6 md:px-8 xl:grid-cols-2">
        <section>
          <SectionTitle kicker="Musim baru" title="Pilih tim asuhanmu" />
          <div className="grid gap-2">
            {TEAMS.map((t) => (
              <TeamCard key={t.id} teamId={t.id} selected={t.id === teamId} tag="Timmu" onClick={() => setTeamId(t.id)} />
            ))}
          </div>
        </section>
        <section className="space-y-8">
          <div>
            <SectionTitle kicker="Format" title="Panjang musim" />
            <div className="flex">
              <button onClick={() => setDouble(false)} className={choice(!double)}>
                5 pekan
              </button>
              <button onClick={() => setDouble(true)} className={choice(double)}>
                10 pekan
              </button>
            </div>
            <p className="mt-3 text-sm text-muted">
              {double ? "Setiap lawan dihadapi dua kali, kandang dan tandang." : "Setiap lawan dihadapi sekali. Satu hasil buruk bisa menentukan."}
            </p>
          </div>
          <div>
            <SectionTitle kicker="Durasi" title="Lama tiap laga" />
            <div className="flex">
              {DURATIONS.map((m) => (
                <button key={m} onClick={() => setMinutes(m)} className={choice(m === minutes)}>
                  {m} menit
                </button>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted">Satu musim sekitar {rounds * minutes} menit permainan, di luar tayangan ulang.</p>
          </div>
        </section>
      </main>
      <footer className="flex items-center justify-between border-t border-line px-4 py-3 md:px-8 md:py-4">
        <button onClick={onHome} className="font-display text-lg font-semibold uppercase tracking-wide text-muted hover:text-paper">
          Kembali
        </button>
        <button
          onClick={() => onStart(createLeague(teamId, { minutes, double, seed: Math.floor(Math.random() * 1e9) }))}
          className="font-display cut-both bg-signal px-6 py-3 text-lg md:px-10 md:text-xl font-bold uppercase tracking-wide text-ink hover:brightness-110"
        >
          Latih {teamById(teamId).name}
        </button>
      </footer>
    </div>
  );
}
