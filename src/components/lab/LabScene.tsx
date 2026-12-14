"use client";

// Halaman uji (/lab): beberapa pemain dari dekat untuk mengkalibrasi model,
// warna jersey, wajah, rambut, animasi lari, tendangan kaki kiri/kanan, dan selebrasi.

import { OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import { TEAMS } from "@/game/teams";
import { appearanceFor } from "../match/footballer/appearance";
import Footballer, { type FootballerDriver, type FootballerLook, type FootballerSample } from "../match/footballer/Footballer";

type Mode = "tendang-kanan" | "tendang-kiri" | "jogging" | "sprint" | "joget" | "diam";

function useDriver(mode: Mode, x: number) {
  return useRef<FootballerDriver>({
    read(out: FootballerSample) {
      out.x = x;
      out.z = 0;
      out.facing = Math.PI / 2; // menghadap kamera (+z)
      out.speed = mode === "jogging" ? 3 : mode === "sprint" ? 6 : 0;
      out.celebrating = mode === "joget";
      out.kickFoot = mode === "tendang-kiri" ? "kiri" : "kanan";
      out.kickPower = 1;
      // Menendang berulang setiap 1,6 detik. ?t=0.2 membekukan pose pada detik tertentu (untuk screenshot).
      const frozen = new URLSearchParams(window.location.search).get("t");
      const t = frozen !== null ? Number(frozen) : (performance.now() / 1000) % 1.6;
      out.sinceKick = mode.startsWith("tendang") ? t : Infinity;
    },
  });
}

const MODES: Mode[] = ["tendang-kanan", "tendang-kiri", "jogging", "sprint", "joget", "diam"];

function Player({ mode, index, keeper }: { mode: Mode; index: number; keeper: boolean }) {
  const x = (index - (MODES.length - 1) / 2) * 1.3;
  const driver = useDriver(mode, x);
  const look = useMemo<FootballerLook>(
    () => ({
      teamId: TEAMS[index % TEAMS.length].id,
      ...TEAMS[index % TEAMS.length].kits[0],
      ...(keeper ? { shirt: "#2bb3a0", shorts: "#1d1d1d", socks: "#2bb3a0" } : {}),
      keeper,
      gloves: "#f2f2f2",
      number: TEAMS[index % TEAMS.length].squad[index].number,
      name: TEAMS[index % TEAMS.length].squad[index].name,
      appearance: appearanceFor(TEAMS[index % TEAMS.length].squad[index].id),
    }),
    [keeper, index],
  );
  return <Footballer look={look} driverRef={driver} />;
}

export default function LabScene() {
  const view = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("view") : null;
  // "dekat" = close-up kepala pemain kedua (untuk memeriksa wajah & rambut).
  const closeX = (1 - (MODES.length - 1) / 2) * 1.3;
  const camera =
    view === "belakang" ? ([0, 1.6, -6.5] as const) : view === "dekat" ? ([closeX + 0.15, 1.72, 0.9] as const) : ([0, 1.5, 6.5] as const);
  const target = view === "dekat" ? ([closeX, 1.62, 0] as const) : ([0, 1, 0] as const);
  return (
    <div className="fixed inset-0 bg-slate-800">
      <Canvas shadows="percentage" camera={{ position: [...camera], fov: 40 }}>
        <color attach="background" args={["#3a4a5e"]} />
        <hemisphereLight args={["#ffffff", "#445544", 1.2]} />
        <directionalLight position={[3, 6, 4]} intensity={2.2} castShadow />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[20, 20]} />
          <meshStandardMaterial color="#3f9b4a" />
        </mesh>
        <Suspense fallback={null}>
          {MODES.map((m, i) => (
            <Player key={m} mode={m} index={i} keeper={i === MODES.length - 1} />
          ))}
        </Suspense>
        <OrbitControls target={[...target]} />
      </Canvas>
      <div className="pointer-events-none absolute left-3 top-3 font-mono text-xs text-white/80">
        {MODES.join(" · ")} (kiri ke kanan dari sudut kamera depan)
      </div>
    </div>
  );
}
