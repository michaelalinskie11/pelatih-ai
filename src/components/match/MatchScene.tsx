"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, type RefObject, Suspense, useRef, useState } from "react";
import { type Mesh, Vector3 } from "three";
import type { StadiumPreset } from "@/game/setup";
import { BALL_RADIUS } from "@/sim/constants";
import type { MatchEvent, MatchState, Role, TeamId } from "@/sim/types";
import MatchPlayer, { type TeamLook } from "./MatchPlayer";
import Pitch from "./Pitch";
import Stadium from "./Stadium";
import type { SimView } from "./simView";

export type CameraMode = "tv" | "atas" | "bebas";

export interface Controls {
  paused: boolean;
  speed: number;
  camera: CameraMode;
}

/** Ringkasan pertandingan untuk HUD (diperbarui beberapa kali per detik, bukan tiap frame). */
export interface HudData {
  t: number;
  phase: MatchState["phase"];
  score: Record<TeamId, number>;
  stats: MatchState["stats"];
  /** Rata-rata stamina pemain lapangan (0..1). */
  stamina: Record<TeamId, number>;
  tactics: MatchState["tactics"];
  feed: MatchEvent[];
  /** Semua gol (untuk memicu komentator). */
  goals: MatchEvent[];
  /** Pemain di lapangan saat ini (untuk panel pergantian pemain). */
  onField: { id: string; team: TeamId; name: string; number: number; role: Role; stamina: number }[];
}

function snapshot(view: SimView): HudData {
  const s = view.state;
  return {
    onField: s.players.map((p) => ({ id: p.id, team: p.team, name: p.name, number: p.number, role: p.role, stamina: p.stamina })),
    t: s.t,
    phase: s.phase,
    score: { home: s.stats.home.goals, away: s.stats.away.goals },
    stats: { home: { ...s.stats.home }, away: { ...s.stats.away } },
    stamina: { home: view.averageStamina("home"), away: view.averageStamina("away") },
    tactics: { home: { ...s.tactics.home }, away: { ...s.tactics.away } },
    feed: s.events.filter((e) => e.type !== "pass").slice(-6),
    goals: s.events.filter((e) => e.type === "goal"),
  };
}

// ---------------------------------------------------------------------------

function SimRunner({
  viewRef,
  controlsRef,
  hypeRef,
  onHud,
}: {
  viewRef: RefObject<SimView>;
  controlsRef: RefObject<Controls>;
  hypeRef: RefObject<number>;
  onHud: (d: HudData) => void;
}) {
  const timer = useRef(0);
  useFrame((_, dt) => {
    const c = controlsRef.current;
    const fresh = viewRef.current.advance(dt, c.paused ? 0 : c.speed);
    if (fresh.some((e) => e.type === "goal")) hypeRef.current = 1;
    timer.current += dt;
    if (timer.current > 0.2 || fresh.some((e) => e.type !== "pass")) {
      timer.current = 0;
      onHud(snapshot(viewRef.current));
    }
  });
  return null;
}

function Ball3D({ viewRef }: { viewRef: RefObject<SimView> }) {
  const mesh = useRef<Mesh>(null);
  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m) return;
    const view = viewRef.current;
    const p = view.ballPos();
    const h = view.ballHeight();
    // Tinggi semu untuk umpan lambung/tembakan (parabola sederhana).
    m.position.set(p.x, BALL_RADIUS + h * h * 1.6, p.y);
    // Bola menggelinding: berputar sesuai arah & kecepatan.
    const vel = view.ballVel();
    m.rotation.z -= (vel.x * dt) / BALL_RADIUS;
    m.rotation.x += (vel.y * dt) / BALL_RADIUS;
  });
  return (
    // Sedikit dibesarkan secara visual agar mudah terlihat dari kamera TV.
    <mesh ref={mesh} castShadow scale={1.35}>
      <icosahedronGeometry args={[BALL_RADIUS, 1]} />
      <meshStandardMaterial color="#ffffff" flatShading roughness={0.5} emissive="#ffffff" emissiveIntensity={0.15} />
    </mesh>
  );
}

function CameraController({ viewRef, controlsRef }: { viewRef: RefObject<SimView>; controlsRef: RefObject<Controls> }) {
  const { camera } = useThree();
  const cam = useRef({ look: new Vector3(), pos: new Vector3(0, 18, 30) });
  useFrame((_, dt) => {
    const mode = controlsRef.current.camera;
    if (mode === "bebas") return; // dikendalikan OrbitControls
    const ball = viewRef.current.ballPos();
    const c = cam.current;
    const k = Math.min(1, dt * 2.5);
    if (mode === "tv") {
      // Kamera siaran TV: dari tribun utama, mengikuti bola menyamping.
      c.pos.lerp(new Vector3(ball.x * 0.75, 12.5, 25), k);
      c.look.lerp(new Vector3(ball.x * 0.9, 0, ball.y * 0.4), k);
    } else {
      // Kamera atas: seperti papan taktik.
      c.pos.lerp(new Vector3(0, 46, 6), k);
      c.look.lerp(new Vector3(0, 0, 0), k);
    }
    camera.position.copy(c.pos);
    camera.lookAt(c.look);
  });
  return null;
}

function FreeCamera({ controlsRef }: { controlsRef: RefObject<Controls> }) {
  const [enabled, setEnabled] = useState(false);
  useFrame(() => {
    const want = controlsRef.current.camera === "bebas";
    if (want !== enabled) setEnabled(want);
  });
  return enabled ? <OrbitControls target={[0, 0, 0]} maxPolarAngle={Math.PI / 2.15} minDistance={8} maxDistance={70} /> : null;
}

// ---------------------------------------------------------------------------

interface Props {
  /** Simulasi dibuat oleh MatchApp agar panel pelatih juga bisa mengubah taktik & mengganti pemain. */
  view: SimView;
  controlsRef: RefObject<Controls>;
  onHud: (d: HudData) => void;
  looks: Record<TeamId, TeamLook>;
  stadium: StadiumPreset;
  /** Berubah setiap ada pergantian pemain, agar daftar pemain di scene diperbarui. */
  rosterVersion: number;
}

function MatchScene({ view, controlsRef, onHud, looks, stadium }: Props) {
  const viewRef = useRef(view);
  const hypeRef = useRef(0);

  return (
    <Canvas shadows="percentage" dpr={[1, 2]} camera={{ fov: 42, near: 0.5, far: 300, position: [0, 18, 30] }}>
      <color attach="background" args={[stadium.sky]} />
      <fog attach="fog" args={[stadium.sky, 60, 140]} />
      <hemisphereLight args={[stadium.hemiSky, stadium.hemiGround, stadium.hemiIntensity]} />
      <ambientLight intensity={0.25} />
      <directionalLight
        position={stadium.sunPosition}
        intensity={stadium.sunIntensity}
        color={stadium.sunColor}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-34}
        shadow-camera-right={34}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-camera-far={90}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-14, 20, -16]} intensity={0.9} color="#cfe0ff" />

      <Pitch grass={stadium.grass} />
      <Stadium hypeRef={hypeRef} preset={stadium} teamColors={[looks.home.shirt, looks.away.shirt]} />
      <Suspense fallback={null}>
        {view.state.players.map((p, i) => (
          <MatchPlayer key={p.id} player={p} index={i} look={looks[p.team]} viewRef={viewRef} />
        ))}
      </Suspense>
      <Ball3D viewRef={viewRef} />

      <SimRunner viewRef={viewRef} controlsRef={controlsRef} hypeRef={hypeRef} onHud={onHud} />
      <CameraController viewRef={viewRef} controlsRef={controlsRef} />
      <FreeCamera controlsRef={controlsRef} />
    </Canvas>
  );
}

export default memo(MatchScene);
