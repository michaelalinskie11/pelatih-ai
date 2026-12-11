"use client";

import { useState } from "react";
import { defaultSetup, type MatchSetup } from "@/game/setup";
import MatchApp from "./MatchApp";
import MatchMenu from "./menu/MatchMenu";

/** Alur aplikasi: menu pengaturan → pertandingan → kembali ke menu. */
export default function AppRoot() {
  const [setup, setSetup] = useState<MatchSetup>(() => defaultSetup());
  const [playing, setPlaying] = useState(false);
  const [matchNo, setMatchNo] = useState(1);

  if (!playing) {
    return (
      <MatchMenu
        initial={setup}
        onKickoff={(s) => {
          setSetup(s);
          setMatchNo((n) => n + 1);
          setPlaying(true);
        }}
      />
    );
  }
  return <MatchApp key={matchNo} setup={setup} seed={matchNo} onExit={() => setPlaying(false)} />;
}
