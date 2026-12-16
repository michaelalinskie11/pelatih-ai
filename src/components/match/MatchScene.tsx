"use client";

import { Environment, Lightformer, OrbitControls, useProgress } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { memo, type RefObject, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { type Mesh, PerspectiveCamera, Vector3 } from "three";
import BallMarker from "./BallMarker";
import { makeBallTexture } from "./ballTexture";
import Coaches, { COACH_X } from "./Coaches";
import type { Cheer } from "./Crowd";
import { bestPlayer, type Standout } from "@/game/bestPlayer";
import type { StadiumPreset } from "@/game/setup";
import { guessQuality, pixelRatio, type Quality } from "@/lib/device";
import { BALL_RADIUS, HALF_LENGTH, HALF_WIDTH } from "@/sim/constants";
import type { MatchEvent, MatchState, Role, TeamId } from "@/sim/types";
import { CEREMONY, ceremonyCamera } from "./ceremony";
import Effects from "./Effects";
import MatchPlayer, { type TeamLook } from "./MatchPlayer";
import Pitch from "./Pitch";
import Stadium from "./Stadium";
import type { PenaltyView } from "./penaltyStage";
import type { ReplayState, SimView } from "./simView";
import Replies from "./Replies";
import TimeoutBoard, { type BoardState } from "./TimeoutBoard";
import type { BallSound } from "./stadiumAudio";

export type CameraMode = "tv" | "pelatih" | "atas" | "bebas";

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
  /** Pembawa bola saat ini, dan kiper yang terakhir menepis bola. */
  owner: string | null;
  parry: { t: number; player: string; team: TeamId } | null;
  /** Pemain terbaik, baru ada setelah peluit akhir. */
  best: Standout | null;
  /** Detik upacara masuk lapangan, atau null jika laga sudah berjalan. */
  ceremony: number | null;
  /** Detik time-out berjalan (null = tidak), dan sisa jatah time-out tuan rumah. */
  timeout: number | null;
  timeoutsLeft: Record<TeamId, number>;
  /** Adu penalti, jika sedang berlangsung atau sudah selesai. */
  penalty: PenaltyView | null;
  /** Pemain di lapangan saat ini (untuk panel pergantian pemain). */
  onField: { id: string; team: TeamId; name: string; number: number; role: Role; stamina: number }[];
}

function snapshot(view: SimView): HudData {
  const s = view.state;
  return {
    onField: s.players.map((p) => ({ id: p.id, team: p.team, name: p.name, number: p.number, role: p.role, stamina: p.stamina })),
    t: s.t,
    ceremony: view.ceremony,
    timeout: view.timeout,
    timeoutsLeft: { ...view.timeoutsLeft },
    penalty: view.stage?.view() ?? null,
    phase: s.phase,
    replay: view.replay,
    score: { home: s.stats.home.goals, away: s.stats.away.goals },
    stats: { home: { ...s.stats.home }, away: { ...s.stats.away } },
    stamina: { home: view.averageStamina("home"), away: view.averageStamina("away") },
    tactics: { home: { ...s.tactics.home }, away: { ...s.tactics.away } },
    feed: s.events.filter((e) => e.type !== "pass").slice(-6),
    goals: s.events.filter((e) => e.type === "goal"),
    owner: s.ball.owner,
    parry: view.parry,
    best: s.phase === "fulltime" ? bestPlayer(s.events, s.stats.home.goals === s.stats.away.goals ? null : s.stats.home.goals > s.stats.away.goals ? "home" : "away") : null,
  };
}

// ---------------------------------------------------------------------------

/**
 * Kamera foto kartu momen: memotret layar sesaat setelah gol dan saat peluit akhir. Berjalan setelah
 * EffectComposer menggambar (prioritas 2), jadi hasil gambar lengkap dengan efeknya.
 */
function MomentCamera({ viewRef, onPhoto }: { viewRef: RefObject<SimView>; onPhoto: (kind: "gol" | "akhir", photo: string, index: number) => void }) {
  const st = useRef({ goals: 0, ended: false, due: [] as { at: number; kind: "gol" | "akhir"; index: number }[], clock: 0 });
  useFrame(({ gl }, dt) => {
    const s = st.current;
    const view = viewRef.current;
    s.clock += dt;
    const goals = view.state.events.filter((e) => e.type === "goal").length;
    if (goals > s.goals) {
      s.due.push({ at: s.clock + 1.1, kind: "gol", index: goals - 1 });
      s.goals = goals;
    }
    if (view.state.phase === "fulltime" && !s.ended) {
      s.ended = true;
      s.due.push({ at: s.clock + 0.6, kind: "akhir", index: goals });
    }
    const now = s.due.filter((d) => d.at <= s.clock);
    if (!now.length) return;
    s.due = s.due.filter((d) => d.at > s.clock);
    // Foto kecil saja: kartu hanya butuh 940 x 600.
    const src = gl.domElement;
    const c = document.createElement("canvas");
    const k = Math.min(1, 1280 / src.width);
    c.width = Math.round(src.width * k);
    c.height = Math.round(src.height * k);
    c.getContext("2d")?.drawImage(src, 0, 0, c.width, c.height);
    const photo = c.toDataURL("image/jpeg", 0.86);
    for (const d of now) onPhoto(d.kind, photo, d.index);
  }, 2);
  return null;
}

function SimRunner({
  viewRef,
  controlsRef,
  cheerRef,
  onHud,
  onBall,
}: {
  viewRef: RefObject<SimView>;
  controlsRef: RefObject<Controls>;
  cheerRef: RefObject<Cheer>;
  onHud: (d: HudData) => void;
  onBall: (kind: BallSound, power: number) => void;
}) {
  const timer = useRef(0);
  const lastReplay = useRef<ReplayState>("off");
  const ball = useRef({ vx: 0, vy: 0, parry: 0 });
  useFrame((_, dt) => {
    const c = controlsRef.current;
    // Selebrasi gol selalu diputar kecepatan normal, meski laga sedang dipercepat.
    const speed = viewRef.current.state.phase === "goal" ? 1 : c.speed;
    const before = viewRef.current.ceremony;
    const fresh = viewRef.current.advance(dt, c.paused ? 0 : before !== null ? 1 : speed);
    const after = viewRef.current.ceremony;
    // Saat pemain bubar dari barisan: kembang api dan tribun bergemuruh.
    if (before !== null && before < CEREMONY.lineup && (after === null || after >= CEREMONY.lineup)) {
      cheerRef.current.show = (cheerRef.current.show ?? 0) + 1;
      // Di bawah ambang papan LED "GOOOL": tribun bergemuruh tanpa merayakan gol.
      cheerRef.current.home = cheerRef.current.away = 0.28;
    }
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
    // Suara bola dipicu tepat di frame kejadiannya, bukan menunggu ringkasan HUD.
    const s = viewRef.current.state;
    const b = ball.current;
    for (const e of fresh) {
      if (e.type === "pass" || e.type === "shot") onBall("tendang", s.players.find((p) => p.id === e.player)?.lastKick?.power ?? 0.5);
      else if (e.type === "steal") onBall("rebut", 0.5);
      else if (e.type === "save") onBall("sarung", 1);
      else if (e.type === "goal") onBall("jaring", 1);
    }
    const parry = viewRef.current.parry;
    if (parry && parry.t !== b.parry) {
      b.parry = parry.t;
      onBall("sarung", 1);
    }
    // Bola membentur papan iklan: arahnya berbalik di tepi lapangan.
    if (!s.ball.owner && ((Math.abs(s.ball.pos.y) > HALF_WIDTH - 0.8 && b.vy * s.ball.vel.y < -1) || (Math.abs(s.ball.pos.x) > HALF_LENGTH - 0.8 && b.vx * s.ball.vel.x < -1))) onBall("papan", 0.6);
    b.vx = s.ball.vel.x;
    b.vy = s.ball.vel.y;
    // Semangat meluruh perlahan (sekitar 6 detik setelah gol).
    cheer.home = Math.max(0, cheer.home - dt * 0.16);
    cheer.away = Math.max(0, cheer.away - dt * 0.16);
    timer.current += dt;
    const replay = viewRef.current.replay;
    const cut = replay !== lastReplay.current; // transisi harus tampil tepat waktu
    lastReplay.current = replay;
    if (cut || timer.current > (viewRef.current.timeout !== null ? 0.5 : 0.2) || before !== after || fresh.some((e) => e.type !== "pass")) {
      timer.current = 0;
      onHud(snapshot(viewRef.current));
    }
  });
  return null;
}

const BALL_VISUAL_SCALE = 1.12;

function Ball3D({ viewRef, controlsRef }: { viewRef: RefObject<SimView>; controlsRef: RefObject<Controls> }) {
  const mesh = useRef<Mesh>(null);
  const texture = useMemo(() => makeBallTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  const axis = useRef(new Vector3());
  const grip = useRef(new Vector3());
  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m) return;
    const view = viewRef.current;
    const p = view.ballPos();
    const h = view.ballHeight();
    // Dibesarkan sedikit hanya dari kamera jauh; dari dekat memakai ukuran bola sungguhan.
    const scale = view.replay === "on" || controlsRef.current.camera === "pelatih" ? 0.68 : BALL_VISUAL_SCALE - view.ballHeld() * 0.34;
    m.scale.setScalar(scale);
    // Tinggi semu untuk umpan lambung/tembakan (parabola sederhana).
    m.position.set(p.x, BALL_RADIUS * scale + h * h * 1.6, p.y);
    const held = view.ballHeld();
    const hand = held > 0.02 ? view.holdPoint() : null;
    if (hand) m.position.lerp(grip.current.set(hand.x, hand.h, hand.y), held);
    // Bola menggelinding: berputar pada sumbu tegak lurus arah gerak (sim y = dunia z).
    const vel = view.ballVel();
    const speed = Math.hypot(vel.x, vel.y);
    if (speed > 0.01) {
      axis.current.set(vel.y, 0, -vel.x).normalize();
      m.rotateOnWorldAxis(axis.current, (speed * dt) / (BALL_RADIUS * scale));
    }
  });
  return (
    <mesh ref={mesh} castShadow>
      <sphereGeometry args={[BALL_RADIUS, 32, 20]} />
      <meshStandardMaterial map={texture} roughness={0.35} emissive="#ffffff" emissiveMap={texture} emissiveIntensity={0.1} />
    </mesh>
  );
}

function CameraController({
  viewRef,
  controlsRef,
  cheerRef,
  me,
}: {
  viewRef: RefObject<SimView>;
  controlsRef: RefObject<Controls>;
  cheerRef: RefObject<Cheer>;
  me: TeamId;
}) {
  const cam = useRef({ look: new Vector3(), pos: new Vector3(0, 18, 30) });
  const zoom = useRef(0);
  const replayCam = useRef({ shot: "" as string, look: new Vector3(), saved: new Vector3() });
  useFrame(({ camera, size }, dt) => {
    // Layar tegak (HP): sudut pandang dilebarkan agar pemain di kiri-kanan bola tetap terlihat.
    const replaying = viewRef.current.replay === "on";
    const wide = (size.width < size.height ? 56 : 34) + (controlsRef.current.camera === "pelatih" && !replaying ? 14 : 0);
    // Kamera TV mendekat saat bola memasuki daerah gawang, seperti juru kamera siaran.
    const near = Math.min(1, Math.max(0, (Math.abs(viewRef.current.ballPos().x) - 9) / 6));
    const tv = controlsRef.current.camera === "tv" && !replaying && viewRef.current.state.phase === "play";
    zoom.current += ((tv ? near : 0) - zoom.current) * Math.min(1, dt * 1.8);
    const fov = wide * (1 - 0.34 * zoom.current);
    if (camera instanceof PerspectiveCamera && Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const mode = controlsRef.current.camera;
    const view = viewRef.current;
    const r = replayCam.current;
    if (view.stage) {
      const shot = view.stage.camera();
      const k = Math.min(1, dt * 3);
      const pen = cam.current;
      pen.pos.lerp(new Vector3(...shot.pos), k);
      pen.look.lerp(new Vector3(...shot.look), k);
      camera.position.copy(pen.pos);
      camera.lookAt(pen.look);
      const fov = size.width < size.height ? 58 : 40;
      if (camera instanceof PerspectiveCamera && camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      return;
    }
    if (view.timeout !== null) {
      // Papan taktik: kamera naik tinggi dan berputar pelan di atas lapangan.
      const a = Math.sin(view.timeout * 0.18) * 0.22;
      const k = Math.min(1, dt * 2.2);
      const board = cam.current;
      board.pos.lerp(new Vector3(Math.sin(a) * 26 - 4, 27, Math.cos(a) * 21), k);
      board.look.lerp(new Vector3(-3.5, 0, 1.2), k);
      camera.position.copy(board.pos);
      camera.lookAt(board.look);
      if (camera instanceof PerspectiveCamera && camera.fov !== 42) {
        camera.fov = 42;
        camera.updateProjectionMatrix();
      }
      return;
    }
    if (view.ceremony !== null) {
      const shot = ceremonyCamera(view.ceremony, size.width < size.height);
      camera.position.set(...shot.pos);
      camera.lookAt(...shot.look);
      if (camera instanceof PerspectiveCamera) {
        camera.fov = shot.fov;
        camera.updateProjectionMatrix();
      }
      // Kamera TV melanjutkan dari bidikan terakhir upacara tanpa melompat.
      cam.current.pos.set(...shot.pos);
      cam.current.look.set(...shot.look);
      return;
    }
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
      c.pos.lerp(new Vector3(ball.x * 0.72 + side * lift * 4, 11 - lift * 2, 29 - lift * 4), k);
      c.look.lerp(new Vector3(ball.x * (0.9 + 0.06 * zoom.current) * (1 - lift) + side * lift * 9, 0.8 + lift * 5.5, (ball.y * 0.35 - (size.width < size.height ? 5 : 1)) * (1 - lift) - lift * 12), k);
    } else if (mode === "pelatih") {
      // Dari balik punggung pelatih kita: pemain mengambil posisi di pinggir lapangan.
      const x = COACH_X[me];
      const sgn = me === "home" ? 1 : -1;
      // Layar tegak lebih sempit: kamera mundur dan lebih sedikit menoleh agar pelatihnya tetap terlihat.
      const tall = size.width < size.height;
      c.pos.lerp(new Vector3(x + sgn * (tall ? 0.35 : 0.95) + ball.x * 0.02, tall ? 2.9 : 2.75, -(HALF_WIDTH + (tall ? 5 : 4.1))), k);
      c.look.lerp(new Vector3(x + (ball.x - x) * (tall ? 0.22 : 0.55), tall ? 1.2 : 0.9, -HALF_WIDTH * 0.2 + ball.y * 0.3), k);
    } else {
      // Kamera atas: seperti papan taktik.
      c.pos.lerp(new Vector3(0, 50, 6), k);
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

function Ready({ onReady }: { onReady: (v: boolean) => void }) {
  useEffect(() => onReady(true), [onReady]);
  return null;
}

/** Layar muat: nama stadion dan kemajuan unduhan. */
function LoadingVeil({ name, neon }: { name: string; neon: [string, string] }) {
  const progress = useProgress((s) => s.progress);
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 bg-ink px-6 text-center" role="status">
      <div className="font-display text-5xl font-extrabold uppercase leading-none md:text-7xl">{name}</div>
      <div className="h-1 w-64 bg-white/10">
        <div className="h-full transition-[width] duration-300" style={{ width: `${Math.max(6, progress)}%`, background: `linear-gradient(90deg, ${neon[0]}, ${neon[1]})` }} />
      </div>
      <div className="text-sm text-muted">Penonton sedang masuk...</div>
    </div>
  );
}

/** Laporkan jika rata-rata gambar di bawah 27 fps selama 4 detik (setelah masa pemuatan). */
function SlowGuard({ onSlow }: { onSlow: () => void }) {
  const t = useRef({ wait: 5, time: 0, frames: 0 });
  useFrame((_, dt) => {
    const s = t.current;
    if (dt > 0.5) return; // tab baru kembali dibuka
    if (s.wait > 0) return void (s.wait -= dt);
    s.time += dt;
    s.frames++;
    if (s.time < 4) return;
    if (s.frames / s.time < 27) onSlow();
    s.time = s.frames = 0;
  });
  return null;
}

function FreeCamera({ viewRef, controlsRef }: { viewRef: RefObject<SimView>; controlsRef: RefObject<Controls> }) {
  const [enabled, setEnabled] = useState(false);
  useFrame(() => {
    const want = controlsRef.current.camera === "bebas" && viewRef.current.replay !== "on";
    if (want !== enabled) setEnabled(want);
  });
  return enabled ? <OrbitControls target={[0, 0, 0]} maxPolarAngle={Math.PI / 2.4} minDistance={6} maxDistance={70} /> : null;
}

// ---------------------------------------------------------------------------

interface Props {
  /** Simulasi dibuat oleh MatchApp agar panel pelatih juga bisa mengubah taktik & mengganti pemain. */
  view: SimView;
  /** Tim yang dilatih pemain di layar ini (derby online: tamu melatih tim tandang). */
  me: TeamId;
  /** Waktu teriakan terakhir pelatih lawan (derby online). */
  themShoutRef: RefObject<number>;
  controlsRef: RefObject<Controls>;
  onHud: (d: HudData) => void;
  onBall: (kind: BallSound, power: number) => void;
  /** Waktu (performance.now) instruksi terakhir: pelatih berteriak dan pemain menyahut. */
  shoutRef: RefObject<number>;
  boardRef: RefObject<BoardState>;
  onPhoto: (kind: "gol" | "akhir", photo: string, index: number) => void;
  looks: Record<TeamId, TeamLook>;
  stadium: StadiumPreset;
  /** Berubah setiap ada pergantian pemain, agar daftar pemain di scene diperbarui. */
  rosterVersion: number;
}

function MatchScene({ view, controlsRef, onHud, onBall, shoutRef, themShoutRef, me, boardRef, onPhoto, looks, stadium }: Props) {
  const viewRef = useRef(view);
  const fanColors = useMemo(
    () => ({ home: [looks.home.shirt, looks.home.shorts] as [string, string], away: [looks.away.shirt, looks.away.shorts] as [string, string] }),
    [looks],
  );
  const cheerRef = useRef<Cheer>({ home: 0, away: 0, goals: { home: 0, away: 0 } });
  // Grafis menyesuaikan perangkat: turun tingkat jika gambar tersendat terus-menerus.
  const [ready, setReady] = useState(false);
  const [quality, setQuality] = useState<Quality>(guessQuality);
  const teamColors = useMemo<[string, string]>(() => [looks.home.shirt, looks.away.shirt], [looks]);
  const crests = useMemo<[string | undefined, string | undefined]>(() => [looks.home.teamId, looks.away.teamId], [looks]);

  const ballColors = useMemo(() => ({ home: looks.home.shirt, away: looks.away.shirt }), [looks]);

  return (
    <>
    <Canvas shadows="percentage" dpr={pixelRatio(quality)} gl={{ antialias: false, powerPreference: "high-performance" }} camera={{ fov: 34, near: 0.5, far: 320, position: [0, 18, 34] }}>
      <color attach="background" args={[stadium.sky]} />
      <fog attach="fog" args={[stadium.horizon, 60, stadium.shape === "arena" ? 210 : 420]} />
      <hemisphereLight args={["#dbe7ff", stadium.grass[1], stadium.ambient]} />
      {/* Lampu utama + lampu seberang: pemain punya sisi terang, sisi redup, dan garis cahaya di tepi badan. */}
      <directionalLight
        position={stadium.sunPosition}
        intensity={stadium.sunIntensity}
        color={stadium.sunColor}
        castShadow
        shadow-mapSize={quality === 2 ? [4096, 4096] : quality === 1 ? [2048, 2048] : [1024, 1024]}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-camera-far={90}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
      />
      <directionalLight position={[-16, 18, -20]} intensity={stadium.sunIntensity * 0.45} color={stadium.shape === "arena" ? "#cfe4ff" : "#8fa8ff"} />
      {/* Pantulan lampu arena pada kulit, sepatu, dan lantai kaca (dihitung sekali). */}
      <Environment resolution={128} frames={1}>
        <color attach="background" args={[stadium.horizon]} />
        <Lightformer intensity={3} position={[0, 12, -14]} scale={[40, 3, 1]} />
        <Lightformer intensity={3} position={[0, 12, 14]} scale={[40, 3, 1]} />
        <Lightformer intensity={2.5} color={stadium.neon[0]} position={[-22, 6, 0]} rotation={[0, Math.PI / 2, 0]} scale={[24, 2, 1]} />
        <Lightformer intensity={2.5} color={stadium.neon[1]} position={[22, 6, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[24, 2, 1]} />
      </Environment>

      <Suspense fallback={null}>
        <Pitch preset={stadium} viewRef={viewRef} cheerRef={cheerRef} teamColors={teamColors} />
        <Stadium cheerRef={cheerRef} viewRef={viewRef} preset={stadium} colors={fanColors} crests={crests} quality={quality} />
        <Coaches shouts={me === "home" ? { home: shoutRef, away: themShoutRef } : { home: themShoutRef, away: shoutRef }} viewRef={viewRef} cheerRef={cheerRef} neon={stadium.neon} bench={stadium.shape === "arena" ? 0.75 : 0.3} />
        {view.state.players.map((p, i) => (
          // Batas sendiri-sendiri: pemain pengganti yang wajahnya belum termuat tidak membuat stadion ikut hilang.
          <Suspense key={p.id} fallback={null}>
            <MatchPlayer player={p} index={i} look={looks[p.team]} viewRef={viewRef} />
          </Suspense>
        ))}
        {/* Di dalam batas yang sama dengan stadion: laga baru berjalan setelah semuanya siap. */}
        <SimRunner viewRef={viewRef} controlsRef={controlsRef} cheerRef={cheerRef} onHud={onHud} onBall={onBall} />
        <Ready onReady={setReady} />
      </Suspense>
      <Ball3D viewRef={viewRef} controlsRef={controlsRef} />
      <BallMarker viewRef={viewRef} colors={ballColors} />
      <Replies viewRef={viewRef} shoutRef={shoutRef} team={me} />
      <TimeoutBoard viewRef={viewRef} boardRef={boardRef} colors={ballColors} />

      <CameraController viewRef={viewRef} controlsRef={controlsRef} cheerRef={cheerRef} me={me} />
      <FreeCamera viewRef={viewRef} controlsRef={controlsRef} />
      <Effects quality={quality} />
      <MomentCamera viewRef={viewRef} onPhoto={onPhoto} />
      <SlowGuard key={quality} onSlow={() => setQuality((q) => Math.max(0, q - 1) as Quality)} />
    </Canvas>
      {!ready && <LoadingVeil name={stadium.name} neon={stadium.neon} />}
    </>
  );
}

export default memo(MatchScene);
