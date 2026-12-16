"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { finishRound, isFinished, type League, leagueMatchSetup, loadLeague, matchSeed, type Result, saveLeague } from "@/game/league";
import { defaultSetup, type MatchSetup } from "@/game/setup";
import { hasWebGL } from "@/lib/device";
import Academy, { type NeuralSides } from "./academy/Academy";
import LeagueHub from "./league/LeagueHub";
import LeagueSetup from "./league/LeagueSetup";
import MatchApp from "./MatchApp";
import DerbyLobby, { type DerbyStart } from "./online/DerbyLobby";
import HomeScreen from "./menu/HomeScreen";
import MatchMenu from "./menu/MatchMenu";

type Screen = "depan" | "persahabatan" | "liga" | "laga" | "laga-liga" | "akademi" | "laga-akademi" | "derby" | "laga-derby";

/** Alur aplikasi: layar depan -> persahabatan (menu -> laga) atau liga (markas -> laga -> markas). */
export default function AppRoot() {
  const [supported] = useState(hasWebGL);
  const [screen, setScreen] = useState<Screen>("depan");
  const [setup, setSetup] = useState<MatchSetup>(() => defaultSetup());
  // Juga menjadi benih acak laga: mulai dari angka acak supaya laga pertama tidak selalu sama.
  const [matchNo, setMatchNo] = useState(() => Math.floor(Math.random() * 1e6));
  const [league, setLeague] = useState<League | null>(loadLeague);
  // Pengaturan laga liga dibekukan saat sepak mula: hasil dicatat sebelum layar laga ditutup.
  const [leagueMatch, setLeagueMatch] = useState<{ setup: MatchSetup; seed: number } | null>(null);

  const [academyMatch, setAcademyMatch] = useState<{ setup: MatchSetup; neural: NeuralSides } | null>(null);
  const [derby, setDerby] = useState<DerbyStart | null>(null);
  const startDerby = useCallback((d: DerbyStart) => {
    setDerby(d);
    setScreen("laga-derby");
  }, []);
  // Objek tetap selama satu derby: MatchApp membuat ulang laga jika objek ini berganti.
  const derbyLink = useMemo(() => (derby ? { link: derby.link, role: derby.role } : undefined), [derby]);

  useEffect(() => saveLeague(league), [league]);

  // Laga tim lain dihitung di latar belakang begitu pekan baru dimulai. Hasilnya hanya bergantung
  // pada benih & pekan, jadi sama saja dengan menghitungnya saat peluit akhir (cadangan jika worker gagal).
  const others = useRef<{ key: string; results: Result[] } | null>(null);
  const weekKey = league && !isFinished(league) ? `${league.seed}:${league.round}` : null;
  useEffect(() => {
    if (!weekKey || !league || others.current?.key === weekKey) return;
    const worker = new Worker(new URL("../game/league.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<Result[]>) => {
      others.current = { key: weekKey, results: e.data };
      worker.terminate();
    };
    worker.postMessage(league);
    return () => worker.terminate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cukup sekali per pekan; mengubah susunan pemain tidak memengaruhi laga lain
  }, [weekKey]);

  const updateLeague = useCallback((fn: (l: League) => League) => setLeague((l) => (l ? fn(l) : l)), []);

  if (!supported) {
    return (
      <main className="fixed inset-0 flex items-center justify-center bg-ink px-6">
        <div className="max-w-lg border-l-4 border-signal bg-panel px-7 py-6">
          <h1 className="font-display text-4xl font-extrabold uppercase leading-none">Browser belum mendukung 3D</h1>
          <p className="mt-4 leading-relaxed">Permainan ini butuh WebGL 2. Coba perbarui browsermu, aktifkan akselerasi perangkat keras di pengaturannya, atau buka lewat Chrome atau Edge terbaru.</p>
        </div>
      </main>
    );
  }
  if (screen === "persahabatan") {
    return (
      <MatchMenu
        initial={setup}
        onHome={() => setScreen("depan")}
        onKickoff={(s) => {
          setSetup(s);
          setMatchNo((n) => n + 1);
          setScreen("laga");
        }}
      />
    );
  }
  if (screen === "laga") return <MatchApp key={matchNo} setup={setup} seed={matchNo} onExit={() => setScreen("persahabatan")} />;
  if (screen === "akademi") {
    return (
      <Academy
        onHome={() => setScreen("depan")}
        onKickoff={(s, neural) => {
          setAcademyMatch({ setup: s, neural });
          setMatchNo((n) => n + 1);
          setScreen("laga-akademi");
        }}
      />
    );
  }
  if (screen === "laga-akademi" && academyMatch) {
    return <MatchApp key={matchNo} setup={academyMatch.setup} neural={academyMatch.neural} seed={matchNo} onExit={() => setScreen("akademi")} />;
  }
  if (screen === "derby") return <DerbyLobby onHome={() => setScreen("depan")} onStart={startDerby} />;
  if (screen === "laga-derby" && derby) {
    return (
      <MatchApp
        key={`derby-${derby.seed}`}
        setup={derby.setup}
        seed={derby.seed}
        online={derbyLink}
        onExit={() => {
          derby.link.close();
          setDerby(null);
          setScreen("derby");
        }}
      />
    );
  }
  if (screen === "laga-liga" && leagueMatch) {
    return (
      <MatchApp
        key={`liga-${leagueMatch.seed}`}
        setup={leagueMatch.setup}
        seed={leagueMatch.seed}
        onFinish={(r) => {
          const ready = others.current;
          updateLeague((l) => finishRound(l, r, ready?.key === `${l.seed}:${l.round}` ? ready.results : undefined));
        }}
        onPress={(r) => updateLeague((l) => ({ ...l, press: { ...l.press, [l.round - 1]: r } }))}
        onExit={() => setScreen("liga")}
      />
    );
  }
  if (screen === "liga") {
    if (!league) return <LeagueSetup onHome={() => setScreen("depan")} onStart={setLeague} />;
    return (
      <LeagueHub
        league={league}
        onChange={updateLeague}
        onHome={() => setScreen("depan")}
        onNewSeason={() => setLeague(null)}
        onPlay={() => {
          const s = leagueMatchSetup(league);
          if (!s) return;
          setLeagueMatch({ setup: s, seed: matchSeed(league, league.round, 9) });
          setScreen("laga-liga");
        }}
      />
    );
  }
  return <HomeScreen league={league} onFriendly={() => setScreen("persahabatan")} onLeague={() => setScreen("liga")} onAcademy={() => setScreen("akademi")} onDerby={() => setScreen("derby")} />;
}
