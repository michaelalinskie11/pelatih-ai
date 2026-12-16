"use client";

// Papan taktik hologram saat time-out: lapangan menggelap, garis dan kisi bercahaya, jalur bahaya
// berdenyut merah, pilar cahaya di atas pemain, dan panah rencana yang mengalir.

import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, CatmullRomCurve3, Color, ConeGeometry, DoubleSide, type Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, TubeGeometry, Vector3 } from "three";
import { type Finding, LANE_Y, type Plan } from "@/coach/timeout";
import { HALF_LENGTH, HALF_WIDTH } from "@/sim/constants";
import { LINES_GLSL } from "./Pitch";
import type { SimView } from "./simView";

export interface BoardState {
  plan: Plan | null;
  findings: Finding[];
  /** -1 jika rencana untuk tim tandang: panah dan jalur bahaya diputar setengah lingkaran. */
  side?: 1 | -1;
}

const CYAN = new Color("#3fe8ff");

function boardMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uShow: { value: 0 } },
    vertexShader: "varying vec2 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform float uTime; uniform float uShow; varying vec2 vP;
      ${LINES_GLSL}
      void main() {
        float lines = lineMask(vP);
        vec2 g = abs(fract(vP / 2.0) - 0.5) / fwidth(vP / 2.0);
        float grid = 1.0 - min(min(g.x, g.y), 1.0);
        // Garis pindai yang menyapu papan dari kiri ke kanan.
        float sweep = exp(-pow((vP.x - mod(uTime * 14.0, 60.0) + 30.0) * 0.35, 2.0));
        vec3 col = vec3(0.01, 0.04, 0.08) + vec3(0.25, 0.9, 1.0) * (lines * 1.6 + grid * 0.12 + sweep * 0.25);
        gl_FragColor = vec4(col, uShow * (0.82 + lines * 0.18));
      }`,
  });
}

function arrowMaterial(color: Color) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uColor: { value: color.clone().multiplyScalar(2.2) } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float uTime; uniform vec3 uColor; varying vec2 vUv; void main() { float dash = step(0.45, fract(vUv.x * 6.0 - uTime * 1.6)); gl_FragColor = vec4(uColor, 0.35 + dash * 0.65); }",
  });
}

// Panah rencana dibangun ulang hanya saat rencana yang disorot berganti.
function rebuild(g: Group | null, plan: Plan | null) {
if (!g) return;
  for (const c of [...g.children]) {
    g.remove(c);
    const m = c as Mesh;
    m.geometry.dispose();
    (m.material as ShaderMaterial).dispose();
  }
  for (const a of plan?.arrows ?? []) {
    const from = new Vector3(a.from.x, 0.12, a.from.y);
    const to = new Vector3(a.to.x, 0.12, a.to.y);
    if (from.distanceTo(to) < 0.6) continue;
    const mid = from.clone().lerp(to, 0.5).setY(0.12 + from.distanceTo(to) * 0.12);
    const curve = new CatmullRomCurve3([from, mid, to]);
    const color = a.kind === "bola" ? new Color("#ffd21f") : CYAN;
    g.add(new Mesh(new TubeGeometry(curve, 32, a.kind === "bola" ? 0.07 : 0.1, 8), arrowMaterial(color)));
    const head = new Mesh(new ConeGeometry(0.3, 0.7, 14), arrowMaterial(color));
    head.position.copy(to);
    head.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), curve.getTangent(1));
    g.add(head);
  }
}

interface Parts {
  board: ShaderMaterial;
  danger: MeshBasicMaterial;
  pillar: Record<"home" | "away", MeshBasicMaterial>;
}

function frame(root: Group | null, arrows: Group | null, st: { fade: number; plan: string }, { board, danger, pillar }: Parts, view: SimView, b: BoardState, t: number, dt: number) {
  if (!root) return;
  st.fade += ((view.timeout !== null ? 1 : 0) - st.fade) * Math.min(1, dt * 4);
  root.visible = st.fade > 0.01;
  if (!root.visible) return;
  board.uniforms.uTime.value = t;
  board.uniforms.uShow.value = st.fade;
  const id = b.plan?.id ?? "";
  if (id !== st.plan) {
    st.plan = id;
    rebuild(arrows, b.plan);
  }
  if (arrows) arrows.rotation.y = b.side === -1 ? Math.PI : 0;
  for (const c of arrows?.children ?? []) ((c as Mesh).material as ShaderMaterial).uniforms.uTime.value = t;
  // Jalur bahaya: pita merah berdenyut di separuh lapangan kita.
  const lane = b.findings.find((f) => f.lane)?.lane;
  const band = root.getObjectByName("bahaya");
  if (band) {
    band.visible = !!lane;
    const side = b.side ?? 1;
    band.position.set((-HALF_LENGTH / 2) * side, 0.08, (lane ? LANE_Y[lane] : 0) * side);
  }
  danger.opacity = (0.18 + Math.sin(t * 4) * 0.1) * st.fade;
  // Pilar cahaya di atas setiap pemain (posisi beku selama time-out).
  const pillars = root.getObjectByName("pilar");
  view.state.players.forEach((p, i) => {
    const m = pillars?.children[i];
    if (!m) return;
    const at = view.playerPos(i);
    m.position.set(at.x, 1.6, at.y);
    (m as Mesh).material = pillar[p.team];
    m.scale.set(1, st.fade, 1);
  });
}

export default function TimeoutBoard({ viewRef, boardRef, colors }: { viewRef: RefObject<SimView>; boardRef: RefObject<BoardState>; colors: { home: string; away: string } }) {
  const group = useRef<Group>(null);
  const arrows = useRef<Group>(null);
  const shown = useRef({ fade: 0, plan: "" as string });
  const board = useMemo(() => boardMaterial(), []);
  const plane = useMemo(() => new PlaneGeometry(HALF_LENGTH * 2 + 2, HALF_WIDTH * 2 + 2).rotateX(-Math.PI / 2), []);
  const danger = useMemo(() => new MeshBasicMaterial({ color: "#ff2a4a", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }), []);
  const pillar = useMemo(() => ({ home: new MeshBasicMaterial({ color: new Color(colors.home).lerp(new Color("#ffffff"), 0.3).multiplyScalar(1.6), transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false }), away: new MeshBasicMaterial({ color: new Color(colors.away).multiplyScalar(1.2), transparent: true, opacity: 0.28, blending: AdditiveBlending, depthWrite: false }) }), [colors]);
  useEffect(
    () => () => {
      board.dispose();
      plane.dispose();
      danger.dispose();
      Object.values(pillar).forEach((m) => m.dispose());
    },
    [board, plane, danger, pillar],
  );

  useEffect(() => () => rebuild(arrows.current, null), []);

  const parts = useMemo(() => ({ board, danger, pillar }), [board, danger, pillar]);
  useFrame(({ clock }, dt) => frame(group.current, arrows.current, shown.current, parts, viewRef.current, boardRef.current, clock.elapsedTime, dt));

  return (
    <group ref={group} visible={false} renderOrder={3}>
      <mesh geometry={plane} material={board} position={[0, 0.05, 0]} renderOrder={3} />
      <mesh name="bahaya" material={danger} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}>
        <planeGeometry args={[HALF_LENGTH, 5.5]} />
      </mesh>
      <group name="pilar">
        {Array.from({ length: 10 }, (_, i) => (
          <mesh key={i} renderOrder={5}>
            <cylinderGeometry args={[0.42, 0.42, 3.2, 24, 1, true]} />
          </mesh>
        ))}
      </group>
      <group ref={arrows} renderOrder={6} />
    </group>
  );
}
