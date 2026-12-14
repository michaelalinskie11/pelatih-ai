"use client";

import { useEffect, useState } from "react";
import { OPPONENT_STYLES, SELF_TAUGHT } from "@/coach/tactics";
import { type AcademyData, count, duration, type Generation, loadAcademy, loadBrain, percent } from "@/game/academy";
import { autoKits } from "@/game/league";
import { DURATIONS, type MatchSetup } from "@/game/setup";
import { defaultLineup, TEAMS, teamById } from "@/game/teams";
import type { NeuralBrain } from "@/sim/neural";
import type { TeamId } from "@/sim/types";
import Crest from "../Crest";
import TopBar from "../menu/TopBar";
import LearningCurve from "./LearningCurve";

export type NeuralSides = Partial<Record<TeamId, NeuralBrain>>;

interface Props {
  onHome: () => void;
  onKickoff: (setup: MatchSetup, neural: NeuralSides) => void;
}

/** null = otak aturan. Untuk tuan rumah artinya kamu yang melatih. */
type Pick = string | null;

function BrainOption({ on, title, note, onClick }: { on: boolean; title: string; note: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center justify-between gap-3 border px-4 py-2.5 text-left transition ${on ? "border-signal bg-panel-2" : "border-line bg-panel hover:border-muted"}`}>
      <span className="font-display text-lg font-bold uppercase">{title}</span>
      <span className="text-right text-sm text-muted">{note}</span>
    </button>
  );
}

export default function Academy({ onHome, onKickoff }: Props) {
  const [data, setData] = useState<AcademyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picks, setPicks] = useState<Record<TeamId, Pick>>({ home: null, away: null });
  const [teams, setTeams] = useState<Record<TeamId, string>>({ home: TEAMS[0].id, away: TEAMS[1].id });
  const [minutes, setMinutes] = useState(2);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadAcademy()
      .then((d) => {
        setData(d);
        // Pilihan awal: kamu melatih tim biasa, melawan generasi yang paling seimbang (bukan yang terkuat).
        const rival = [...d.generations].sort((a, b) => Math.abs(a.win + a.draw / 2 - 0.5) - Math.abs(b.win + b.draw / 2 - 0.5))[0];
        setPicks({ home: null, away: rival?.file ?? null });
      })
      .catch(() => setError("Otak hasil latihan belum ada. Jalankan rl/train.py lalu rl/export.py."));
  }, []);

  async function start() {
    setLoading(true);
    setError(null);
    try {
      const [home, away] = await Promise.all([picks.home, picks.away].map((f) => (f ? loadBrain(f) : undefined)));
      const kits = autoKits(teams.home, teams.away);
      onKickoff(
        {
          home: { teamId: teams.home, kit: kits.home, ...defaultLineup(teamById(teams.home)) },
          away: { teamId: teams.away, kit: kits.away, styleId: away ? SELF_TAUGHT.id : OPPONENT_STYLES[2].id, ...defaultLineup(teamById(teams.away)) },
          stadiumId: "gor-tertutup",
          minutes,
        },
        { home, away },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
    }
  }

  const note = (g: Generation) => `${duration(g.minutes)}, menang ${percent(g.win)}`;
  const side = (id: TeamId) => {
    const other: TeamId = id === "home" ? "away" : "home";
    return (
      <section>
        <h2 className="font-display mb-3 text-2xl font-bold uppercase">{id === "home" ? "Tuan rumah" : "Tamu"}</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          {TEAMS.map((t) => (
            <button
              key={t.id}
              title={t.name}
              aria-label={t.name}
              disabled={teams[other] === t.id}
              onClick={() => setTeams({ ...teams, [id]: t.id })}
              className={`border p-1.5 transition disabled:opacity-20 ${teams[id] === t.id ? "border-signal bg-panel-2" : "border-line hover:border-muted"}`}
            >
              <Crest teamId={t.id} size={36} />
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <BrainOption
            on={picks[id] === null}
            title={id === "home" ? "Kamu yang melatih" : "Tim biasa"}
            note={id === "home" ? "dibantu asisten" : "otak aturan"}
            onClick={() => setPicks({ ...picks, [id]: null })}
          />
          {data?.generations.map((g, i) => (
            <BrainOption key={g.file} on={picks[id] === g.file} title={`Generasi ${i + 1}`} note={note(g)} onClick={() => setPicks({ ...picks, [id]: g.file })} />
          ))}
        </div>
      </section>
    );
  };

  const best = data?.generations.at(-1);
  return (
    <div className="scanlines fixed inset-0 flex flex-col overflow-hidden bg-ink">
      <TopBar onHome={onHome} />
      <main className="animate-slide-in min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-8">
        <div className="grid gap-x-12 gap-y-8 xl:grid-cols-[1fr_1.15fr]">
          <section>
            <h1 className="font-display text-5xl font-extrabold uppercase leading-none">Akademi AI</h1>
            <p className="mt-4 max-w-xl leading-relaxed text-muted">
              Pemain di sini tidak diberi aturan cara bermain. Mereka belajar sendiri dari mencoba: gol bernilai baik, kebobolan bernilai buruk.
              {best && ` Generasi terbaik lahir setelah ${duration(best.minutes)} latihan dan ${count(best.samples)} keputusan.`}
            </p>
            <div className="mt-6">{data && <LearningCurve curve={data.curve} generations={data.generations} />}</div>
          </section>
          <div className="grid content-start gap-8 md:grid-cols-2">
            {side("home")}
            {side("away")}
          </div>
        </div>
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 md:gap-5 md:px-8 md:py-4">
        <button onClick={onHome} className="font-display hidden text-lg font-semibold uppercase tracking-wide text-muted hover:text-paper sm:block">
          Kembali
        </button>
        <div className="flex flex-1 flex-wrap items-center justify-between gap-3 sm:flex-none md:gap-5">
          {error && <span className="text-sm text-live">{error}</span>}
          <div className="flex">
            {DURATIONS.map((m) => (
              <button
                key={m}
                onClick={() => setMinutes(m)}
                className={`font-display -ml-px border px-2.5 py-2 text-base font-bold md:px-4 md:text-lg uppercase first:ml-0 ${m === minutes ? "border-signal text-signal" : "border-line text-muted hover:text-paper"}`}
              >
                {m} menit
              </button>
            ))}
          </div>
          <button onClick={start} disabled={!data || loading} className="font-display cut-both bg-signal px-6 py-3 text-lg md:px-10 md:text-xl font-bold uppercase tracking-wide text-ink hover:brightness-110 disabled:opacity-30">
            {loading ? "Memuat otak..." : "Kickoff"}
          </button>
        </div>
      </footer>
    </div>
  );
}
