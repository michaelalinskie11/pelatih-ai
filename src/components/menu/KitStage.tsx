"use client";

// Pratinjau jersey di menu: pemain sungguhan dari kedua tim, berputar pelan.

import { Environment, Lightformer } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import { kitOf, type MatchSetup } from "@/game/setup";
import { teamById } from "@/game/teams";
import { guessQuality, pixelRatio } from "@/lib/device";
import { appearanceFor } from "../match/footballer/appearance";
import Footballer, { type FootballerDriver, type FootballerLook } from "../match/footballer/Footballer";

function Model({ side, x }: { side: MatchSetup["home"]; x: number }) {
  const { teamId } = side;
  const { shirt, shorts, socks } = kitOf(side);
  const id = side.starters.at(-1)!;
  const look = useMemo<FootballerLook>(() => {
    const p = teamById(teamId).squad.find((q) => q.id === id)!;
    return { teamId, shirt, shorts, socks, keeper: false, gloves: "#ffffff", number: p.number, name: p.name, appearance: appearanceFor(p.id) };
  }, [teamId, id, shirt, shorts, socks]);
  const driver = useRef<FootballerDriver>({
    read(out) {
      out.x = x;
      out.z = 0;
      out.facing = Math.PI / 2 + (performance.now() / 1000) * 0.7;
      out.speed = 0;
      out.sinceKick = Infinity;
      out.celebrating = false;
    },
  });
  return <Footballer look={look} driverRef={driver} />;
}

export default function KitStage({ setup }: { setup: MatchSetup }) {
  return (
    <div className="mb-6 h-[min(44vh,400px)] border border-line bg-[radial-gradient(ellipse_at_50%_90%,#1d2a45,#080c15_70%)]">
      <Canvas dpr={Math.max(1, pixelRatio(guessQuality()))} camera={{ fov: 26, position: [0, 1.15, 4.9] }} onCreated={({ camera }) => camera.lookAt(0, 0.92, 0)}>
        <hemisphereLight args={["#dfe9ff", "#141c2c", 0.8]} />
        <directionalLight position={[2, 4, 4]} intensity={2.6} />
        <Environment resolution={64} frames={1}>
          <Lightformer intensity={3} position={[0, 4, 4]} scale={[8, 2, 1]} />
          <Lightformer intensity={3} color="#8fd8ff" position={[-5, 2, -2]} rotation={[0, Math.PI / 2, 0]} scale={[6, 2, 1]} />
        </Environment>
        <Suspense fallback={null}>
          <Model side={setup.home} x={-1.35} />
          <Model side={setup.away} x={1.35} />
        </Suspense>
      </Canvas>
    </div>
  );
}
