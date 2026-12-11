"use client";

import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { CanvasTexture, type Group, SRGBColorSpace } from "three";
import type { Player } from "@/sim/types";
import { Ball, Block } from "./parts";
import { TEAMS } from "./teams";
import type { SimView } from "./simView";

const SKIN_TONES = ["#c68b59", "#e0ac76", "#8d5a3b", "#d9a066", "#b07548"];
const HAIR = ["#1e1e1e", "#3b2416", "#111111", "#5a3d26"];

/** Nomor punggung digambar di kanvas lalu dipakai sebagai tekstur. */
function useNumberTexture(num: number, color: string) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = color;
    g.font = "bold 92px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(num), 64, 70);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
  }, [num, color]);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

interface Rig {
  root: Group | null;
  body: Group | null;
  legL: Group | null;
  legR: Group | null;
  armL: Group | null;
  armR: Group | null;
}

interface Props {
  player: Player;
  index: number;
  viewRef: RefObject<SimView>;
}

/** Satu pemain: membaca posisi dari simulasi setiap frame (diinterpolasi agar mulus). */
export default function PlayerModel({ player, index, viewRef }: Props) {
  const team = TEAMS[player.team];
  const keeper = player.role === "GK";
  const shirt = keeper ? team.keeper : team.primary;
  const shorts = keeper ? "#222" : player.team === "home" ? "#ffffff" : "#1d2b55";
  const skin = SKIN_TONES[(player.number + (player.team === "home" ? 0 : 2)) % SKIN_TONES.length];
  const hair = HAIR[player.number % HAIR.length];
  const numberTex = useNumberTexture(player.number, keeper ? "#222" : team.secondary);

  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const legL = useRef<Group>(null);
  const legR = useRef<Group>(null);
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  // Fase awal berbeda per pemain agar langkah mereka tidak serempak.
  const anim = useRef({ phase: index * 1.37, facing: 0 });

  useFrame(({ clock }, dt) => {
    const view = viewRef.current;
    const rig: Rig = {
      root: root.current,
      body: body.current,
      legL: legL.current,
      legR: legR.current,
      armL: armL.current,
      armR: armR.current,
    };
    if (!rig.root || !rig.body) return;
    const pos = view.playerPos(index);
    const speed = view.playerSpeed(index);
    const facing = view.playerFacing(index);

    rig.root.position.set(pos.x, 0, pos.y);
    // Arah hadap: sudut simulasi (dari sumbu x) diubah ke rotasi Y di 3D, diputar halus.
    const want = Math.atan2(Math.cos(facing), Math.sin(facing));
    const a = anim.current;
    let diff = want - a.facing;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    a.facing += diff * Math.min(1, dt * 12);
    rig.root.rotation.y = a.facing;

    // Lari: ayunan kaki & tangan sebanding kecepatan.
    const run = Math.min(1, speed / 5);
    a.phase += dt * (4 + speed * 2.2);
    const swing = Math.sin(a.phase) * 0.9 * run;
    if (rig.legL) rig.legL.rotation.x = swing;
    if (rig.legR) rig.legR.rotation.x = -swing;
    if (rig.armL) rig.armL.rotation.x = -swing * 0.8;
    if (rig.armR) rig.armR.rotation.x = swing * 0.8;

    // Selebrasi gol: pencetak gol melompat-lompat dengan tangan terangkat.
    const celebrating = view.celebrating(player.id);
    const t = clock.elapsedTime;
    rig.body.position.y = celebrating ? Math.abs(Math.sin(t * 9)) * 0.5 : Math.abs(Math.sin(a.phase)) * 0.06 * run;
    if (celebrating && rig.armL && rig.armR) {
      rig.armL.rotation.z = -2.7;
      rig.armR.rotation.z = 2.7;
    } else if (rig.armL && rig.armR) {
      rig.armL.rotation.z = keeper ? -0.35 : 0;
      rig.armR.rotation.z = keeper ? 0.35 : 0;
    }
  });

  return (
    <group ref={root}>
      <group ref={body}>
        {/* Kaki: celana, kaus kaki, sepatu */}
        {(
          [
            [legL, -0.13],
            [legR, 0.13],
          ] as const
        ).map(([ref, x]) => (
          <group key={x} ref={ref} position={[x, 0.78, 0]}>
            <Block size={[0.22, 0.32, 0.24]} position={[0, -0.14, 0]} color={shorts} />
            <Block size={[0.18, 0.36, 0.2]} position={[0, -0.48, 0]} color={shirt} />
            <Block size={[0.2, 0.1, 0.32]} position={[0, -0.72, 0.05]} color="#1a1a1a" />
          </group>
        ))}
        {/* Badan (jersey) + nomor punggung */}
        <Block size={[0.6, 0.66, 0.36]} position={[0, 1.12, 0]} color={shirt} />
        <mesh position={[0, 1.16, -0.185]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.42, 0.42]} />
          <meshStandardMaterial map={numberTex} transparent />
        </mesh>
        {/* Lengan */}
        {(
          [
            [armL, -0.39],
            [armR, 0.39],
          ] as const
        ).map(([ref, x]) => (
          <group key={x} ref={ref} position={[x, 1.4, 0]}>
            <Block size={[0.16, 0.3, 0.18]} position={[0, -0.12, 0]} color={shirt} />
            <Block size={[0.13, 0.28, 0.15]} position={[0, -0.4, 0]} color={skin} />
            {keeper && <Ball radius={0.1} position={[0, -0.58, 0]} color="#f5f5f5" />}
          </group>
        ))}
        {/* Kepala */}
        <Block size={[0.44, 0.44, 0.42]} position={[0, 1.7, 0]} color={skin} />
        <Block size={[0.47, 0.13, 0.45]} position={[0, 1.96, -0.01]} color={hair} />
        {[-0.1, 0.1].map((ex) => (
          <Block key={ex} size={[0.06, 0.08, 0.02]} position={[ex, 1.74, 0.215]} color="#1a1a1a" castShadow={false} />
        ))}
      </group>
    </group>
  );
}
