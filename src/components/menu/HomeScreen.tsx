"use client";

import { useState } from "react";
import Crest from "@/components/Crest";
import { isFinished, type League, standings } from "@/game/league";
import { TEAMS, teamById } from "@/game/teams";
import HeroScene from "./HeroScene";
import TopBar from "./TopBar";

interface Props {
  league: League | null;
  onFriendly: () => void;
  onLeague: () => void;
  onAcademy: () => void;
  onDerby: () => void;
}

function leagueStatus(league: League | null): string {
  if (!league) return "Pilih satu tim, hadapi lima lawan, dan rebut piala Liga Jajanan.";
  const name = teamById(league.teamId).name;
  if (isFinished(league)) return `Musim ${name} sudah selesai. Lihat siapa yang mengangkat piala.`;
  const position = standings(league.results).findIndex((r) => r.teamId === league.teamId) + 1;
  return `${name}, pekan ${league.round + 1} dari ${league.fixtures.length}${league.round ? `, peringkat ${position}` : ""}.`;
}

export default function HomeScreen({ league, onFriendly, onLeague, onAcademy, onDerby }: Props) {
  // Klub yang tampil di panggung: milikmu di liga, atau pilihan acak setiap kunjungan.
  const [shown, setShown] = useState(() => league?.teamId ?? TEAMS[Math.floor(Math.random() * TEAMS.length)].id);
  const team = teamById(shown);
  return (
    <div className="fixed inset-0 overflow-hidden bg-ink">
      <div className="absolute inset-x-0 top-0 h-[62%] lg:h-full">
        <HeroScene teamId={shown} />
      </div>
      {/* Bayangan di sisi tulisan supaya tetap terbaca di atas panggung. */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,#04060c_38%,transparent_64%)] lg:bg-[linear-gradient(90deg,#04060c_8%,rgba(4,6,12,0.82)_34%,transparent_58%)]" />
      <div className="pointer-events-none relative flex h-full flex-col">
        <div className="pointer-events-auto">
          <TopBar />
        </div>
        <main className="flex min-h-0 flex-1 flex-col justify-end gap-5 overflow-y-auto px-5 pb-5 lg:max-w-[38rem] lg:justify-center lg:px-12">
          <div className="animate-slide-in hidden lg:block">
            <h1 className="font-display text-[clamp(3.2rem,5.4vw,5.4rem)] font-extrabold uppercase leading-[0.86]">
              Kamu yang
              <br />
              bicara,
              <br />
              <span style={{ color: `color-mix(in oklab, ${team.accent} 72%, white)` }}>tim yang lari.</span>
            </h1>
            <p className="mt-5 max-w-md text-lg leading-snug text-paper/75">Latih tim futsal dengan bahasa sehari-hari. Asistenmu mengubahnya menjadi taktik di lapangan.</p>
          </div>
          <div className="animate-slide-in pointer-events-auto grid gap-2.5">
            <button onClick={onLeague} className="cut-right group bg-signal py-4 pl-6 pr-10 text-left text-ink transition hover:brightness-110">
              <div className="font-display text-4xl font-extrabold uppercase leading-none lg:text-5xl">{league ? "Lanjutkan liga" : "Mulai liga"}</div>
              <p className="mt-1.5 leading-snug">{leagueStatus(league)}</p>
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button onClick={onFriendly} className="glass px-5 py-4 text-left transition hover:bg-white/15">
                <div className="font-display text-2xl font-bold uppercase leading-none">Laga persahabatan</div>
                <p className="mt-2 hidden text-sm text-paper/70 sm:block">Satu laga bebas. Tim, stadion, dan lawan kamu yang atur.</p>
              </button>
              <button onClick={onAcademy} className="glass px-5 py-4 text-left transition hover:bg-white/15">
                <div className="font-display text-2xl font-bold uppercase leading-none">Akademi AI</div>
                <p className="mt-2 hidden text-sm text-paper/70 sm:block">Lawan tim yang belajar futsal sendiri dari nol.</p>
              </button>
              <button onClick={onDerby} className="glass col-span-2 flex items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-white/15">
                <div className="font-display text-2xl font-bold uppercase leading-none">Derby online</div>
                <p className="text-sm text-paper/70">Dua pelatih, dua perangkat: tantang temanmu.</p>
              </button>
            </div>
          </div>
        </main>
        <nav aria-label="Pilih klub yang ditampilkan" className="pointer-events-auto flex items-center justify-between gap-4 px-5 pb-5 lg:justify-end lg:px-12 lg:pb-8">
          <div className="hidden text-right lg:block">
            <div className="font-display text-3xl font-extrabold uppercase leading-none">{team.name}</div>
            <div className="mt-1 text-sm text-paper/70">{team.motto}</div>
          </div>
          <div className="flex flex-1 justify-between gap-1.5 lg:flex-none">
            {TEAMS.map((t) => (
              <button
                key={t.id}
                onClick={() => setShown(t.id)}
                aria-label={`Tampilkan ${t.name}`}
                aria-pressed={t.id === shown}
                className={`glass grid h-13 w-13 place-items-center transition lg:h-16 lg:w-16 ${t.id === shown ? "" : "opacity-60 hover:opacity-100"}`}
                style={t.id === shown ? { boxShadow: `inset 0 -3px 0 ${t.accent}` } : undefined}
              >
                <Crest teamId={t.id} size={40} />
              </button>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}
