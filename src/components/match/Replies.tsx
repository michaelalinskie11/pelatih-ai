"use client";

// Balon komik di atas pemain saat pelatih memberi instruksi: "SIAP!", "GAS!", "OKE, COACH!".

import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { CanvasTexture, type Group, type Sprite, SRGBColorSpace } from "three";
import type { TeamId } from "@/sim/types";
import type { SimView } from "./simView";

const WORDS = ["SIAP!", "GAS!", "OKE, COACH!", "BERES!", "AYO!"];
const DELAY = 900;
const LENGTH = 2000;

function bubble(word: string): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 200;
  const g = c.getContext("2d")!;
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const draw = () => {
    g.clearRect(0, 0, 320, 200);
    g.lineJoin = "round";
    g.beginPath();
    g.ellipse(160, 80, 146, 66, 0, 0, Math.PI * 2);
    g.moveTo(136, 138);
    g.lineTo(150, 194);
    g.lineTo(188, 136);
    g.strokeStyle = "#0b0d14";
    g.lineWidth = 14;
    g.stroke();
    g.fillStyle = "#ffffff";
    g.fill();
    g.fillStyle = "#0b0d14";
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-comic") || "Impact";
    g.font = `64px ${font}, Impact, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(word, 160, 84, 250);
    t.needsUpdate = true;
  };
  draw();
  document.fonts?.ready.then(draw);
  return t;
}

export default function Replies({ viewRef, shoutRef, team }: { viewRef: RefObject<SimView>; shoutRef: RefObject<number>; team: TeamId }) {
  const group = useRef<Group>(null);
  const textures = useMemo(() => WORDS.map(bubble), []);
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures]);
  const pick = useRef({ at: 0, who: [] as number[] });
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const view = viewRef.current;
    const at = shoutRef.current;
    const age = performance.now() - at - DELAY;
    g.visible = at > 0 && age > 0 && age < LENGTH && view.replay !== "on";
    if (!g.visible) return;
    if (pick.current.at !== at) {
      // Tiga pemain lapangan tuan rumah menyahut dengan kata yang berbeda-beda.
      const home = view.state.players.map((p, i) => ({ p, i })).filter(({ p }) => p.team === team && p.role !== "GK");
      pick.current = { at, who: home.map((x) => x.i).slice(0, 3) };
      g.children.forEach((o, k) => {
        const m = (o as Sprite).material;
        m.map = textures[(Math.floor(at) + k * 2) % textures.length];
        m.needsUpdate = true;
      });
    }
    g.children.forEach((o, k) => {
      const i = pick.current.who[k];
      const mine = age - k * 180;
      o.visible = i !== undefined && mine > 0;
      if (!o.visible) return;
      const pos = view.playerPos(i);
      // Muncul membesar dengan sedikit pantulan, lalu mengecil.
      const pop = Math.min(1, mine / 160) * (1 + Math.sin(Math.min(1, mine / 320) * Math.PI) * 0.25) * Math.min(1, Math.max(0, (LENGTH - age) / 200));
      o.position.set(pos.x, 2.75, pos.y);
      o.scale.set(2.5 * pop, 1.56 * pop, 1);
    });
  });
  return (
    <group ref={group} visible={false}>
      {[0, 1, 2].map((k) => (
        <sprite key={k} renderOrder={5}>
          <spriteMaterial transparent depthTest={false} toneMapped={false} />
        </sprite>
      ))}
    </group>
  );
}
