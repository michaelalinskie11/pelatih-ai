"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Hud from "./match/Hud";
import MatchScene, { type Controls, type HudData } from "./match/MatchScene";

export default function MatchApp() {
  const [seed, setSeed] = useState(1);
  const [controls, setControls] = useState<Controls>({ paused: false, speed: 1, camera: "tv" });
  const [hud, setHud] = useState<HudData | null>(null);
  const [showStats, setShowStats] = useState(true);

  // Scene 3D membaca kontrol lewat ref agar tidak perlu render ulang setiap kali tombol ditekan.
  const controlsRef = useRef(controls);
  useEffect(() => {
    controlsRef.current = controls;
  }, [controls]);

  // Spasi = jeda/main.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        setControls((c) => ({ ...c, paused: !c.paused }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onHud = useCallback((d: HudData) => setHud(d), []);
  const newMatch = () => {
    setHud(null);
    setSeed((s) => s + 1);
    setControls((c) => ({ ...c, paused: false }));
  };

  return (
    <main className="fixed inset-0 overflow-hidden bg-slate-950 font-sans">
      <div className="absolute inset-0">
        <MatchScene key={seed} seed={seed} controlsRef={controlsRef} onHud={onHud} />
      </div>
      <Hud
        hud={hud}
        controls={controls}
        setControls={setControls}
        onNewMatch={newMatch}
        showStats={showStats}
        setShowStats={setShowStats}
      />
    </main>
  );
}
