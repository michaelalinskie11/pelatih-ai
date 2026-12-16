"use client";

// Grafis siaran di atas lapangan: cincin menyala di kaki pemain yang membawa bola, plus namanya.

import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, CanvasTexture, Color, DoubleSide, type Group, type Mesh, type MeshBasicMaterial, SRGBColorSpace, type Sprite } from "three";
import type { TeamId } from "@/sim/types";
import { backName } from "./footballer/kit";
import type { SimView } from "./simView";

function drawTag(label: { g: CanvasRenderingContext2D; t: CanvasTexture }, player: string, number: number, color: string) {
  const c = label.g;
  c.clearRect(0, 0, 384, 72);
  c.font = "700 42px 'Barlow Condensed', 'Arial Narrow', sans-serif";
  c.textBaseline = "middle";
  const name = backName(player);
  const w = Math.min(300, c.measureText(name).width) + 84;
  const x = (384 - w) / 2;
  c.fillStyle = "rgba(6,10,20,0.82)";
  c.fillRect(x, 8, w, 56);
  c.fillStyle = color;
  c.fillRect(x, 8, 54, 56);
  c.fillStyle = "#ffffff";
  c.textAlign = "center";
  c.strokeStyle = "rgba(0,0,0,0.6)";
  c.lineWidth = 5;
  c.strokeText(String(number), x + 27, 38);
  c.fillText(String(number), x + 27, 38);
  c.textAlign = "left";
  c.fillText(name, x + 66, 38, 300);
  label.t.needsUpdate = true;
}

export default function BallMarker({ viewRef, colors }: { viewRef: RefObject<SimView>; colors: Record<TeamId, string> }) {
  const group = useRef<Group>(null);
  const ring = useRef<Mesh>(null);
  const tag = useRef<Sprite>(null);
  const shown = useRef({ id: "", fade: 0 });
  const label = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 384;
    c.height = 72;
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return { g: c.getContext("2d")!, t };
  }, []);
  useEffect(() => () => label.t.dispose(), [label]);

  useFrame(({ clock }, dt) => {
    const g = group.current;
    if (!g || !ring.current || !tag.current) return;
    const view = viewRef.current;
    const s = view.state;
    const st = shown.current;
    const i = view.replay === "on" || view.ceremony !== null || view.stage !== null || s.phase !== "play" ? -1 : s.players.findIndex((p) => p.id === s.ball.owner);
    st.fade += ((i >= 0 ? 1 : 0) - st.fade) * Math.min(1, dt * 10);
    g.visible = st.fade > 0.03;
    const p = s.players[i];
    if (p) {
      const at = view.playerPos(i);
      g.position.set(at.x, 0, at.y);
      if (st.id !== p.id) {
        st.id = p.id;
        const color = colors[p.team];
        (ring.current.material as MeshBasicMaterial).color.copy(new Color(color).lerp(new Color("#ffffff"), 0.35).multiplyScalar(2.2));
        drawTag(label, p.name, p.number, color);
      }
    }
    ring.current.rotation.z = clock.elapsedTime * 1.2;
    (ring.current.material as MeshBasicMaterial).opacity = st.fade * 0.85;
    tag.current.material.opacity = st.fade;
  });

  return (
    <group ref={group} visible={false}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.62, 0.74, 48, 1, 0, Math.PI * 1.7]} />
        <meshBasicMaterial transparent depthWrite={false} blending={AdditiveBlending} side={DoubleSide} toneMapped={false} />
      </mesh>
      <sprite ref={tag} position={[0, 2.35, 0]} scale={[2.4, 0.45, 1]}>
        <spriteMaterial map={label.t} transparent depthTest={false} toneMapped={false} />
      </sprite>
    </group>
  );
}
