"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { memo, type RefObject, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { type Mesh, PerspectiveCamera, Vector3 } from "three";
import { makeBallTexture } from "./ballTexture";
import type { Cheer } from "./Crowd";
import { bestPlayer, type Standout } from "@/game/bestPlayer";
import type { StadiumPreset } from "@/game/setup";
import { isTouchDevice } from "@/lib/device";
import { BALL_RADIUS, HALF_LENGTH } from "@/sim/constants";
import type { MatchEvent, MatchState, Role, TeamId } from "@/sim/types";
import MatchPlayer, { type TeamLook } from "./MatchPlayer";
import Pitch from "./Pitch";
import Stadium from "./Stadium";
import type { ReplayState, SimView } from "./simView";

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
  replay: ReplayState;
  score: Record<TeamId, number>;
  stats: MatchState["stats"];
  /** Rata-rata stamina pemain lapangan (0..1). */
  stamina: Record<TeamId, number>;
  tactics: MatchState["tactics"];
  feed: MatchEvent[];
  /** Semua gol (untuk memicu komentator). */
  goals: MatchEvent[];
  /** Pemain terbaik, baru ada setelah peluit akhir. */
  best: Standout | null;
  /** Pemain di lapangan saat ini (untuk panel pergantian pemain). */
  onField: { id: string; team: TeamId; name: string; number: number; role: Role; stamina: number }[];
}

function snapshot(view: SimView): HudData {
  const s = view.state;
  return {
    onField: s.players.map((p) => ({ id: p.id, team: p.team, name: p.name, number: p.number, role: p.role, stamina: p.stamina })),
    t: s.t,
    phase: s.phase,
    replay: view.replay,
    score: { home: s.stats.home.goals, away: s.stats.away.goals },
    stats: { home: { ...s.stats.home }, away: { ...s.stats.away } },
    stamina: { home: view.averageStamina("home"), away: view.averageStamina("away") },
    tactics: { home: { ...s.tactics.home }, away: { ...s.tactics.away } },
    feed: s.events.filter((e) => e.type !== "pass").slice(-6),
    goals: s.events.filter((e) => e.type === "goal"),
    best: s.phase === "fulltime" ? bestPlayer(s.events, s.stats.home.goals === s.stats.away.goals ? null : s.stats.home.goals > s.stats.away.goals ? "home" : "away") : null,
  };
}

// ---------------------------------------------------------------------------

function SimRunner({
  viewRef,
  controlsRef,
  cheerRef,
  onHud,
}: {
  viewRef: RefObject<SimView>;
  controlsRef: RefObject<Controls>;
  cheerRef: RefObject<Cheer>;
  onHud: (d: HudData) => void;
}) {
  const timer = useRef(0);
  const lastReplay = useRef<ReplayState>("off");
  useFrame((_, dt) => {
    const c = controlsRef.current;
    // Selebrasi gol selalu diputar kecepatan normal, meski laga sedang dipercepat.
    const speed = viewRef.current.state.phase === "goal" ? 1 : c.speed;
    const fresh = viewRef.current.advance(dt, c.paused ? 0 : speed);
    const cheer = cheerRef.current;
    for (const e of fresh) {
      if (e.type === "goal") {
        cheer[e.team] = 1;
        cheer.goals[e.team] += 1;
      } else if (e.type === "shot") {
        // Tembakan: pendukung tim penyerang ikut berdiri sebentar.
        cheer[e.team] = Math.max(cheer[e.team], 0.3);
      }
    }
    // Semangat meluruh perlahan (sekitar 6 detik setelah gol).
    cheer.home = Math.max(0, cheer.home - dt * 0.16);
    cheer.away = Math.max(0, cheer.away - dt * 0.16);
    timer.current += dt;
    const replay = viewRef.current.replay;
    const cut = replay !== lastReplay.current; // transisi harus tampil tepat waktu
    lastReplay.current = replay;
    if (cut || timer.current > 0.2 || fresh.some((e) => e.type !== "pass")) {
      timer.current = 0;
      onHud(snapshot(viewRef.current));
    }
  });
  return null;
}

const BALL_VISUAL_SCALE = 1.35;

function Ball3D({ viewRef }: { viewRef: RefObject<SimView> }) {
  const mesh = useRef<Mesh>(null);
  const texture = useMemo(() => makeBallTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  const axis = useRef(new Vector3());
  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m) return;
    const view = viewRef.current;
    const p = view.ballPos();
    const h = view.ballHeight();
    // Tinggi semu untuk umpan lambung/tembakan (parabola sederhana).
    m.position.set(p.x, BALL_RADIUS * BALL_VISUAL_SCALE + h * h * 1.6, p.y);
    // Bola menggelinding: berputar pada sumbu tegak lurus arah gerak (sim y = dunia z).
    const vel = view.ballVel();
    const speed = Math.hypot(vel.x, vel.y);
    if (speed > 0.01) {
      axis.current.set(vel.y, 0, -vel.x).normalize();
      m.rotateOnWorldAxis(axis.current, (speed * dt) / (BALL_RADIUS * BALL_VISUAL_SCALE));
    }
  });
  return (
    // Sedikit dibesarkan secara visual agar mudah terlihat dari kamera TV.
    <mesh ref={mesh} castShadow scale={BALL_VISUAL_SCALE}>
      <sphereGeometry args={[BALL_RADIUS, 32, 20]} />
      <meshStandardMaterial map={texture} roughness={0.42} emissive="#ffffff" emissiveMap={texture} emissiveIntensity={0.12} />
    </mesh>
  );
}

function CameraController({
  viewRef,
  controlsRef,
  cheerRef,
}: {
  viewRef: RefObject<SimView>;
  controlsRef: RefObject<Controls>;
  cheerRef: RefObject<Cheer>;
}) {
  const cam = useRef({ look: new Vector3(), pos: new Vector3(0, 18, 30) });
  const replayCam = useRef({ shot: "" as string, look: new Vector3(), saved: new Vector3() });
  useFrame(({ camera, size }, dt) => {
    // Layar tegak (HP): sudut pandang dilebarkan agar pemain di kiri-kanan bola tetap terlihat.
    const fov = size.width < size.height ? 62 : 42;
    if (camera instanceof PerspectiveCamera && camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const mode = controlsRef.current.camera;
    const view = viewRef.current;
    const r = replayCam.current;
    if (view.replay === "on") {
      const b = view.ballPos();
      const side = view.replaySide;
      const shot = view.replayShot;
      const cut = shot !== r.shot;
      if (!r.shot) r.saved.copy(camera.position);
      r.shot = shot;
      // Belakang gawang: bidikan nyaris tetap agar gawang, kiper, dan penembak selalu masuk bingkai
      // (digeser sedikit karena sisi kanan layar tertutup panel pelatih).
      const look = shot === "samping" ? new Vector3(b.x, 0.9, b.y) : new Vector3(side * 18, 0.5, b.y * 0.3 - side * 1.5);
      // Ganti sudut = potongan langsung; di dalam satu sudut kamera mengikuti bola dengan halus.
      r.look.lerp(look, cut ? 1 : Math.min(1, dt * 7));
      if (shot === "samping") camera.position.set(side * (HALF_LENGTH - 9), 2.6, 11);
      else camera.position.set(side * (HALF_LENGTH + 5), 6.5, 0);
      camera.lookAt(r.look);
      return;
    }
    if (r.shot) {
      r.shot = "";
      camera.position.copy(r.saved); // kembalikan posisi untuk kamera bebas
    }
    if (mode === "bebas") return; // dikendalikan OrbitControls
    const ball = viewRef.current.ballPos();
    const c = cam.current;
    const k = Math.min(1, dt * 2.5);
    if (mode === "tv") {
      // Kamera siaran TV: dari tribun utama, mengikuti bola menyamping.
      // Saat selebrasi gol, kamera sedikit mendongak ke tribun yang berpesta.
      const cheer = cheerRef.current;
      const party = Math.max(cheer.home, cheer.away);
      const lift = viewRef.current.state.phase === "goal" ? Math.min(1, party * 1.4) : 0;
      const side = cheer.home >= cheer.away ? -1 : 1;
      c.pos.lerp(new Vector3(ball.x * 0.75 + side * lift * 4, 12.5 - lift * 2.5, 25 - lift * 3), k);
      c.look.lerp(new Vector3(ball.x * 0.9 * (1 - lift) + side * lift * 9, lift * 6.5, ball.y * 0.4 * (1 - lift) - lift * 10), k);
    } else {
      // Kamera atas: seperti papan taktik.
      c.pos.lerp(new Vector3(0, 46, 6), k);
      c.look.lerp(new Vector3(0, 0, 0), k);
    }
    camera.position.copy(c.pos);
    // Getaran kecil saat stadion bergemuruh setelah gol.
    const quake = Math.max(cheerRef.current.home, cheerRef.current.away);
    if (quake > 0.6) {
      const a = (quake - 0.6) * 0.25;
      camera.position.x += (Math.random() - 0.5) * a;
      camera.position.y += (Math.random() - 0.5) * a;
    }
    camera.lookAt(c.look);
  });
  return null;
}

function FreeCamera({ viewRef, controlsRef }: { viewRef: RefObject<SimView>; controlsRef: RefObject<Controls> }) {
  const [enabled, setEnabled] = useState(false);
  useFrame(() => {
    const want = controlsRef.current.camera === "bebas" && viewRef.current.replay !== "on";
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
  const fanColors = useMemo(
    () => ({ home: [looks.home.shirt, looks.home.shorts] as [string, string], away: [looks.away.shirt, looks.away.shorts] as [string, string] }),
    [looks],
  );
  const cheerRef = useRef<Cheer>({ home: 0, away: 0, goals: { home: 0, away: 0 } });
  // HP: resolusi, bayangan, dan jumlah penonton dikurangi agar tetap lancar dan tidak cepat panas.
  const light = useMemo(() => isTouchDevice(), []);
  const preset = useMemo(() => (light ? { ...stadium, crowd: stadium.crowd * 0.55 } : stadium), [light, stadium]);

  return (
    <Canvas shadows="percentage" dpr={light ? [1, 1.5] : [1, 2]} camera={{ fov: 42, near: 0.5, far: 300, position: [0, 18, 30] }}>
      <color attach="background" args={[stadium.sky]} />
      <fog attach="fog" args={[stadium.sky, 60, 140]} />
      <hemisphereLight args={[stadium.hemiSky, stadium.hemiGround, stadium.hemiIntensity]} />
      <ambientLight intensity={0.25} />
      <directionalLight
        position={stadium.sunPosition}
        intensity={stadium.sunIntensity}
        color={stadium.sunColor}
        castShadow
        shadow-mapSize={light ? [1024, 1024] : [2048, 2048]}
        shadow-camera-left={-34}
        shadow-camera-right={34}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-camera-far={90}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-14, 20, -16]} intensity={0.9} color="#cfe0ff" />

      <Pitch grass={stadium.grass} />
      <Stadium
        cheerRef={cheerRef}
        preset={preset}
        colors={fanColors}
        crests={[looks.home.teamId, looks.away.teamId]}
      />
      <Suspense fallback={null}>
        {view.state.players.map((p, i) => (
          <MatchPlayer key={p.id} player={p} index={i} look={looks[p.team]} viewRef={viewRef} />
        ))}
      </Suspense>
      <Ball3D viewRef={viewRef} />

      <SimRunner viewRef={viewRef} controlsRef={controlsRef} cheerRef={cheerRef} onHud={onHud} />
      <CameraController viewRef={viewRef} controlsRef={controlsRef} cheerRef={cheerRef} />
      <FreeCamera viewRef={viewRef} controlsRef={controlsRef} />
    </Canvas>
  );
}

export default memo(MatchScene);
