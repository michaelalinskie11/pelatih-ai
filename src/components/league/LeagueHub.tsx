"use client";

import { useEffect, useRef, useState } from "react";
import { fallbackNews, newsInput } from "@/coach/news";
import { bonusOf, isFinished, type League, type News } from "@/game/league";
import { lineupProblem } from "@/game/setup";
import { SquadStep } from "../menu/MatchMenu";
import TopBar from "../menu/TopBar";
import Newspaper from "./Newspaper";
import { MatchLine, NextMatch, Scorers, SeasonEnd, Table, Training, Welcome } from "./parts";

interface Props {
  league: League;
  /** Menerima fungsi agar perubahan yang datang terlambat (berita AI) tidak menimpa data terbaru. */
  onChange: (update: (l: League) => League) => void;
  onHome: () => void;
  onPlay: () => void;
  onNewSeason: () => void;
}

type Tab = "klasemen" | "jadwal" | "skuad";
const TABS: [Tab, string][] = [
  ["klasemen", "Klasemen"],
  ["jadwal", "Jadwal"],
  ["skuad", "Skuad"],
];
const CTA = "font-display cut-both shrink-0 bg-signal px-6 py-3 text-lg md:px-10 md:text-xl font-bold uppercase tracking-wide text-ink hover:brightness-110 disabled:opacity-30";

async function fetchNews(body: unknown): Promise<News> {
  const r = await fetch("/api/news", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Markas tim selama musim: laga berikutnya, klasemen, koran, jadwal, dan skuad. */
export default function LeagueHub({ league, onChange, onHome, onPlay, onNewSeason }: Props) {
  const [tab, setTab] = useState<Tab>("klasemen");
  const finished = isFinished(league);
  const lastRound = league.round - 1;
  const news = league.news[lastRound];
  const problem = lineupProblem({ teamId: league.teamId, kit: 0, ...league.lineup });

  // Minta berita untuk pekan terakhir jika belum ada (juga setelah halaman dimuat ulang).
  const asked = useRef(-1);
  useEffect(() => {
    if (lastRound < 0 || news || asked.current === lastRound) return;
    const input = newsInput(league, lastRound);
    if (!input) return;
    asked.current = lastRound;
    const { seed } = league;
    const publish = (item: News) => onChange((l) => (l.seed === seed ? { ...l, news: { ...l.news, [lastRound]: item } } : l));
    fetchNews(input)
      .then(publish)
      .catch(() => publish(fallbackNews(input)));
  }, [league, lastRound, news, onChange]);

  return (
    <div className="scanlines fixed inset-0 flex flex-col overflow-hidden bg-ink">
      <TopBar onHome={onHome}>
        <nav className="flex min-w-0 items-stretch overflow-x-auto md:ml-6">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`font-display border-b-4 px-3 text-base md:px-5 md:text-lg font-semibold uppercase tracking-wide ${
                tab === id ? "border-signal text-paper" : "border-transparent text-muted hover:text-paper"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </TopBar>

      <main className="min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-8">
        {tab === "klasemen" && (
          <div className="grid gap-8 xl:grid-cols-[1.25fr_1fr]">
            <div className="min-w-0 space-y-8">
              {finished ? <SeasonEnd league={league} /> : <NextMatch league={league} />}
              {!finished && <Training league={league} onPick={(id) => onChange((l) => ({ ...l, focus: { ...l.focus, [l.round]: id } }))} />}
              <Table league={league} />
            </div>
            <div className="space-y-8">
              {lastRound >= 0 ? <Newspaper round={lastRound} news={news} press={league.press?.[lastRound]} /> : <Welcome league={league} />}
              {lastRound >= 0 && (
                <div className="grid gap-8 md:grid-cols-2">
                  <section>
                    <h3 className="font-display mb-2 text-xl font-bold uppercase">Hasil pekan {lastRound + 1}</h3>
                    {league.results
                      .filter((r) => r.round === lastRound)
                      .map((r) => (
                        <MatchLine key={r.home} fixture={r} result={r} mine={league.teamId} />
                      ))}
                  </section>
                  <Scorers league={league} />
                </div>
              )}
            </div>
          </div>
        )}
        {tab === "jadwal" && (
          <div className="grid gap-x-10 gap-y-7 md:grid-cols-2 xl:grid-cols-3">
            {league.fixtures.map((round, i) => (
              <section key={i}>
                <h3 className={`font-display mb-2 text-xl font-bold uppercase ${i === league.round ? "text-signal" : ""}`}>
                  Pekan {i + 1}
                  {i === league.round && " (berikutnya)"}
                </h3>
                {round.map((f) => (
                  <MatchLine key={f.home} fixture={f} result={league.results.find((r) => r.round === i && r.home === f.home)} mine={league.teamId} />
                ))}
              </section>
            ))}
          </div>
        )}
        {tab === "skuad" && (
          <SquadStep
            setup={{
              home: { teamId: league.teamId, kit: 0, ...league.lineup, bonus: bonusOf(league, league.teamId) },
              away: { teamId: league.teamId, kit: 1, styleId: "", starters: [], bench: [] },
              stadiumId: "",
              minutes: league.minutes,
            }}
            setSetup={(s) => onChange((l) => ({ ...l, lineup: { starters: s.home.starters, bench: s.home.bench } }))}
          />
        )}
      </main>

      <footer className="flex items-center justify-end gap-5 border-t border-line px-4 py-3 md:px-8 md:py-4">
        {finished ? (
          <button onClick={onNewSeason} className={CTA}>
            Musim baru
          </button>
        ) : (
          <>
            <AbandonButton onConfirm={onNewSeason} />
            {problem && <span className="text-sm text-live">{problem}</span>}
            <button onClick={onPlay} disabled={!!problem} className={CTA}>
              Main pekan {league.round + 1}
            </button>
          </>
        )}
      </footer>
    </div>
  );
}

/** Menghapus musim berjalan tidak bisa dibatalkan, jadi perlu dua klik. */
function AbandonButton({ onConfirm }: { onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <button
      onClick={() => (sure ? onConfirm() : setSure(true))}
      onBlur={() => setSure(false)}
      className={`font-display mr-auto text-base font-semibold uppercase ${sure ? "text-live" : "text-muted hover:text-paper"}`}
    >
      {sure ? "Klik lagi untuk menghapus musim ini" : "Ulang dari awal"}
    </button>
  );
}
