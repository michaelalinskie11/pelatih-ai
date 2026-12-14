"use client";

// Panggung 3D di layar depan: tiga bintang klub berdiri di lantai LED, di depan lambang raksasa.

import { Environment, Lightformer } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { AdditiveBlending, CanvasTexture, Color, DoubleSide, type Group, PlaneGeometry, SRGBColorSpace, Vector3 } from "three";
import { crestUrl } from "@/game/crests";
import { teamById } from "@/game/teams";
import { guessQuality, pixelRatio } from "@/lib/device";
import Effects from "../match/Effects";
import { appearanceFor } from "../match/footballer/appearance";
import Footballer, { type FootballerDriver, type FootballerLook } from "../match/footballer/Footballer";
import { courtMaterial } from "../match/Pitch";

const SPOTS: [number, number, number][] = [
  [0, 0.75, 0],
  [-1.15, -0.35, 0.16],
  [1.15, -0.35, -0.16],
];

function Star({ teamId, slot, number }: { teamId: string; slot: number; number: number }) {
  const look = useMemo<FootballerLook>(() => {
    const team = teamById(teamId);
    const p = team.squad.find((x) => x.number === number)!;
    return { teamId, ...team.kits[0], keeper: false, gloves: "#ffffff", number: p.number, name: p.name, appearance: appearanceFor(p.id) };
  }, [teamId, number]);
  const born = useRef<number | null>(null);
  const driver = useRef<FootballerDriver>({
    read(out) {
      const now = performance.now() / 1000;
      born.current ??= now;
      const age = now - born.current;
      const [x, z, turn] = SPOTS[slot];
      out.x = x;
      out.z = z;
      out.facing = Math.PI / 2 + turn;
      out.speed = 0;
      out.sinceKick = Infinity;
      // Bergantian bersorak: yang di tengah lebih dulu.
      out.celebrating = age > 0.6 && (age + 14 - slot * 4.5) % 14 < 4;
    },
  });
  return <Footballer look={look} driverRef={driver} />;
}

function drawWall({ g, t }: { g: CanvasRenderingContext2D; t: CanvasTexture }, crest: HTMLImageElement, teamId: string, now: number) {
  const team = teamById(teamId);
  g.fillStyle = "#04060c";
  g.fillRect(0, 0, 1280, 640);
  for (let i = -4; i < 16; i++) {
    const x = i * 110 + ((now * 36) % 110);
    g.globalAlpha = 0.42 + 0.22 * Math.sin(i * 1.7 + now * 0.8);
    g.fillStyle = i % 2 ? team.kits[0].shirt : team.kits[1].shirt;
    g.beginPath();
    g.moveTo(x, 640);
    g.lineTo(x + 44, 640);
    g.lineTo(x + 304, 0);
    g.lineTo(x + 260, 0);
    g.fill();
  }
  g.globalAlpha = 1;
  if (crest.complete && crest.naturalWidth) g.drawImage(crest, 640 - 150, 152, 300, 336);
  g.fillStyle = "rgba(0,0,0,0.22)";
  for (let y = 0; y < 640; y += 5) g.fillRect(0, y, 1280, 2);
  t.needsUpdate = true;
}

/** Dinding LED: lambang klub di tengah pita warna yang bergerak. */
function Wall({ teamId }: { teamId: string }) {
  const wall = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 1280;
    c.height = 640;
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    return { g: c.getContext("2d")!, t: tex };
  }, []);
  useEffect(() => () => wall.t.dispose(), [wall]);
  const crest = useMemo(() => {
    const img = new Image();
    img.src = crestUrl(teamId);
    return img;
  }, [teamId]);
  const last = useRef(0);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    if (now - last.current < 0.05) return;
    last.current = now;
    drawWall(wall, crest, teamId, now);
  });
  return (
    <mesh position={[0, 2.05, -5.2]}>
      <planeGeometry args={[13, 6.5]} />
      <meshBasicMaterial map={wall.t} color={[0.75, 0.75, 0.75]} toneMapped={false} />
    </mesh>
  );
}

function Floor({ color }: { color: string }) {
  const floor = useMemo(() => courtMaterial([color, color]), [color]);
  const geo = useMemo(() => new PlaneGeometry(44, 30).rotateX(-Math.PI / 2), []);
  useEffect(() => () => floor.mat.dispose(), [floor]);
  const uniforms = useRef(floor.uniforms);
  useEffect(() => {
    uniforms.current = floor.uniforms;
  }, [floor]);
  useFrame(({ clock }) => {
    uniforms.current.uTime.value = clock.elapsedTime;
  });
  return <mesh geometry={geo} material={floor.mat} receiveShadow />;
}

/** Cincin cahaya yang berputar pelan mengelilingi panggung. */
function Rings({ color }: { color: string }) {
  const group = useRef<Group>(null);
  const glow = useMemo(() => new Color(color).lerp(new Color("#ffffff"), 0.15).multiplyScalar(2.4), [color]);
  useFrame(({ clock }) => {
    group.current?.children.forEach((m, i) => {
      m.rotation.z = clock.elapsedTime * (i % 2 ? -0.16 : 0.12) + i;
    });
  });
  return (
    <group ref={group} position={[0, 2.05, -4.9]}>
      {[2.1, 2.4, 2.85].map((r, i) => (
        <mesh key={r}>
          <ringGeometry args={[r, r + [0.07, 0.03, 0.14][i], 96, 1, 0, [4.4, 5.6, 2.1][i]]} />
          <meshBasicMaterial color={glow} side={DoubleSide} blending={AdditiveBlending} transparent opacity={0.9} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

const aim = new Vector3();
function Drift() {
  useFrame(({ camera, clock, size, pointer }) => {
    const t = clock.elapsedTime;
    const wide = size.width >= 900;
    // Layar lebar: pemain di kanan, tulisan di kiri. HP: pemain di atas, menu di bawah.
    const shift = wide ? -1.45 : 0;
    camera.position.set(shift + Math.sin(t * 0.16) * 0.55 + pointer.x * 0.25, 1.35 + pointer.y * 0.1, wide ? 6.1 : 5.6);
    camera.lookAt(aim.set(shift, wide ? 0.82 : 0.62, 0));
  });
  return null;
}

export default function HeroScene({ teamId }: { teamId: string }) {
  const [quality] = useState(guessQuality);
  const team = teamById(teamId);
  const stars = useMemo(() => team.squad.filter((p) => p.position !== "GK").sort((a, b) => b.shooting + b.pace - a.shooting - a.pace).slice(0, quality ? 3 : 1), [team, quality]);
  return (
    <Canvas shadows="percentage" dpr={Math.max(1, pixelRatio(quality))} gl={{ antialias: false, powerPreference: "high-performance" }} camera={{ fov: 36, near: 0.1, far: 80, position: [0, 1.4, 6] }}>
      <color attach="background" args={["#04060c"]} />
      <fog attach="fog" args={["#04060c", 8, 24]} />
      <hemisphereLight args={["#cfe0ff", "#101828", 0.55]} />
      <directionalLight position={[2.5, 4.5, 5]} intensity={2.6} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-4} shadow-camera-right={4} shadow-camera-top={4} shadow-camera-bottom={-2} shadow-normalBias={0.02} />
      <spotLight position={[-4, 4, -3]} intensity={90} angle={0.7} penumbra={0.6} color={team.accent} />
      <spotLight position={[4, 4, -3]} intensity={90} angle={0.7} penumbra={0.6} color="#8fd8ff" />
      <Environment resolution={128} frames={1}>
        <color attach="background" args={["#0a1020"]} />
        <Lightformer intensity={3} position={[0, 5, 6]} scale={[10, 2, 1]} />
        <Lightformer intensity={4} color="#8fd8ff" position={[-6, 3, 0]} rotation={[0, Math.PI / 2, 0]} scale={[6, 2, 1]} />
        <Lightformer intensity={4} color={team.accent} position={[6, 3, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[6, 2, 1]} />
      </Environment>
      <Floor color={team.accent} />
      <Wall teamId={teamId} />
      <Rings color={team.accent} />
      <Suspense fallback={null}>
        {stars.map((p, i) => (
          <Star key={p.id} teamId={teamId} slot={i} number={p.number} />
        ))}
      </Suspense>
      <Drift />
      <Effects quality={quality} />
    </Canvas>
  );
}
