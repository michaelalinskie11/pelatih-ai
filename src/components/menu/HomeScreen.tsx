"use client";

import Crest from "@/components/Crest";
import { isFinished, type League, standings } from "@/game/league";
import { TEAMS, teamById } from "@/game/teams";
import TopBar from "./TopBar";

interface Props {
  league: League | null;
  onFriendly: () => void;
  onLeague: () => void;
  onAcademy: () => void;
}

function leagueStatus(league: League | null): string {
  if (!league) return "Pilih satu tim, hadapi lima lawan, dan rebut piala Liga Jajanan.";
  const name = teamById(league.teamId).name;
  if (isFinished(league)) return `Musim ${name} sudah selesai. Lihat siapa yang mengangkat piala.`;
  const position = standings(league.results).findIndex((r) => r.teamId === league.teamId) + 1;
  return `${name}, pekan ${league.round + 1} dari ${league.fixtures.length}${league.round ? `, peringkat ${position}` : ""}.`;
}

export default function HomeScreen({ league, onFriendly, onLeague, onAcademy }: Props) {
  return (
    <div className="scanlines fixed inset-0 flex flex-col overflow-y-auto bg-ink">
      <TopBar />
      <main className="animate-slide-in mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-8 px-6 py-8">
        <div className="flex flex-wrap items-center gap-6">
          {TEAMS.map((t) => (
            <Crest key={t.id} teamId={t.id} size={88} />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <button onClick={onLeague} className="bg-signal px-8 py-8 text-left text-ink transition hover:brightness-105">
            <div className="font-display text-6xl font-extrabold uppercase leading-none">{league ? "Lanjutkan liga" : "Mulai liga"}</div>
            <p className="mt-4 max-w-lg text-lg leading-snug">{leagueStatus(league)}</p>
          </button>
          <div className="grid gap-4">
            <button onClick={onFriendly} className="border border-line bg-panel px-7 py-6 text-left transition hover:border-muted hover:bg-panel-2">
              <div className="font-display text-3xl font-bold uppercase leading-none">Laga persahabatan</div>
              <p className="mt-3 text-muted">Satu pertandingan bebas. Tim, jersey, stadion, dan gaya main lawan kamu yang atur.</p>
            </button>
            <button onClick={onAcademy} className="border border-line bg-panel px-7 py-6 text-left transition hover:border-muted hover:bg-panel-2">
              <div className="font-display text-3xl font-bold uppercase leading-none">Akademi AI</div>
              <p className="mt-3 text-muted">Lawan tim yang belajar futsal sendiri dari nol, atau adu dua generasinya.</p>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
