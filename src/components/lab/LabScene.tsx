"use client";

// Halaman uji (/lab): beberapa pemain dari dekat untuk mengkalibrasi model,
// warna jersey, wajah, rambut, animasi lari, tendangan kaki kiri/kanan, dan selebrasi.

import { OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import {
  type Bone,
  MeshStandardMaterial,
  type SkinnedMesh,
  Vector3,
} from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { TEAMS } from "@/game/teams";
import { appearanceFor } from "../match/footballer/appearance";
import Footballer, {
  type FootballerDriver,
  type FootballerLook,
  type FootballerSample,
} from "../match/footballer/Footballer";
import {
  aimBone,
  COACH_URL,
  MOTION_URL,
  playAll,
  usePeopleTextures,
} from "../match/footballer/people";

type Mode =
  "tendang-kanan" | "tendang-kiri" | "jogging" | "sprint" | "joget" | "diam";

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
      const t =
        frozen !== null ? Number(frozen) : (performance.now() / 1000) % 1.6;
      out.sinceKick = mode.startsWith("tendang") ? t : Infinity;
    },
  });
}

const MODES: Mode[] = [
  "tendang-kanan",
  "tendang-kiri",
  "jogging",
  "sprint",
  "joget",
  "diam",
];

/**
 * Uji arah badan (?view=gerak): bola di depan kamera, lima pemain dalam situasi berbeda.
 * Sudut simulasi: 0 = +x, PI/2 = +z (ke arah kamera).
 */
const MOVES_TEST: { label: string; facing: number; speed: number }[] = [
  { label: "mundur pelan menjauhi bola", facing: -Math.PI / 2, speed: 2.4 },
  { label: "berlari ke arah bola", facing: Math.PI / 2, speed: 3.2 },
  { label: "berlari menyamping", facing: 0, speed: 3.2 },
  { label: "berdiri membelakangi bola", facing: -Math.PI / 2, speed: 0 },
  { label: "sprint menjauhi bola", facing: -Math.PI / 2, speed: 6 },
];
const TEST_BALL = { x: 0, z: 3.2 };
function MoveTest({ index }: { index: number }) {
  const m = MOVES_TEST[index];
  const x = (index - (MOVES_TEST.length - 1) / 2) * 1.5;
  const team = TEAMS[index % TEAMS.length];
  const driver = useRef<FootballerDriver>({
    read(out: FootballerSample) {
      Object.assign(out, {
        x,
        z: 0,
        facing: m.facing,
        speed: m.speed,
        sinceKick: Infinity,
        celebrating: false,
        kickFoot: "kanan",
        kickPower: 0,
        ball: TEST_BALL,
        hasBall: false,
      });
    },
  });
  const look = useMemo<FootballerLook>(
    () => ({
      teamId: team.id,
      ...team.kits[0],
      keeper: false,
      gloves: "#f2f2f2",
      number: team.squad[index].number,
      name: team.squad[index].name,
      appearance: appearanceFor(team.squad[index].id),
    }),
    [team, index],
  );
  return <Footballer look={look} driverRef={driver} />;
}

/** Potret pelatih untuk panel komik (?view=potret&gerak=instruksi&t=detik): latar transparan, cahaya keras dari samping. */
function Portrait() {
  const q = new URLSearchParams(window.location.search);
  const gltf = useGLTF(COACH_URL);
  const motion = useGLTF(MOTION_URL);
  const [body, normal, head] = usePeopleTextures([
    "pelatih0-badan",
    "pelatih0-badan-normal",
    "pelatih0-kepala",
  ]);
  const root = useMemo(() => {
    const o = cloneSkinned(gltf.scene.children[0]);
    o.traverse((m) => {
      if ((m as Bone).isBone && typeof m.userData.name === "string")
        m.name = m.userData.name;
      if ((m as SkinnedMesh).isSkinnedMesh) {
        (m as SkinnedMesh).material = new MeshStandardMaterial(
          m.name.startsWith("kepala")
            ? { map: head, roughness: 0.6 }
            : { map: body, normalMap: normal, roughness: 0.8 },
        );
        m.frustumCulled = false;
      }
    });
    const name = q.get("gerak") ?? "instruksi";
    const { mixer } = playAll(o, motion.animations, [name], name);
    mixer.setTime(Number(q.get("t") ?? 1));
    if (q.get("tunjuk")) {
      // Telunjuk ke arah pembaca: lengan diputar ke depan kamera, jari selain telunjuk ditekuk.
      o.updateMatrixWorld(true);
      const bone = (n: string) => o.getObjectByName(`Bip01_R_${n}`) as Bone;
      const at = new Vector3(0.1, 1.42, 1.6);
      aimBone(bone("UpperArm"), bone("Forearm"), at, 1);
      aimBone(bone("Forearm"), bone("Hand"), at, 1);
      aimBone(bone("Hand"), bone("Finger1"), at, 1);
      aimBone(bone("Finger1"), bone("Finger11"), at, 1);
      for (const f of ["2", "3", "4"])
        for (const k of ["", "1", "2"]) bone(`Finger${f}${k}`)?.rotateZ(-1.15);
    }
    return o;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- alamat halaman tidak berubah selama halaman terbuka
  }, [gltf, motion, body, normal, head]);
  return (
    <primitive
      object={root}
      rotation={[0, Number(q.get("putar") ?? 0.35), 0]}
    />
  );
}

/** Uji penyelamatan (?view=kiper&t=detik): lima kiper mengejar bola dari kiri jauh sampai kanan jauh. */
const REACHES = [-1.35, -0.7, 0, 0.7, 1.35];
function Keeper({ off, x }: { off: number; x: number }) {
  const team = TEAMS[0];
  const p = team.squad[0];
  const ball = { x: x + off, y: 0.5 + Math.abs(off) * 0.4, z: 0.1 };
  const driver = useRef<FootballerDriver>({
    read(out: FootballerSample) {
      const frozen = new URLSearchParams(window.location.search).get("t");
      const t =
        frozen !== null ? Number(frozen) : (performance.now() / 1000) % 2.4;
      Object.assign(out, {
        x,
        z: 0,
        facing: Math.PI / 2,
        speed: 0,
        sinceKick: Infinity,
        celebrating: false,
        save: { since: t, ...ball },
        holding: 0,
      });
    },
  });
  const look = useMemo<FootballerLook>(
    () => ({
      teamId: team.id,
      shirt: "#2bb3a0",
      shorts: "#1d1d1d",
      socks: "#2bb3a0",
      keeper: true,
      gloves: "#f2f2f2",
      number: 1,
      name: p.name,
      appearance: appearanceFor(p.id),
    }),
    [team, p],
  );
  return (
    <group>
      <Footballer look={look} driverRef={driver} />
      <mesh position={[ball.x, ball.y, ball.z + 0.12]}>
        <sphereGeometry args={[0.13, 20, 14]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
    </group>
  );
}

function Player({
  mode,
  index,
  keeper,
}: {
  mode: Mode;
  index: number;
  keeper: boolean;
}) {
  const x = (index - (MODES.length - 1) / 2) * 1.3;
  const driver = useDriver(mode, x);
  const look = useMemo<FootballerLook>(
    () => ({
      teamId: TEAMS[index % TEAMS.length].id,
      ...TEAMS[index % TEAMS.length].kits[0],
      ...(keeper
        ? { shirt: "#2bb3a0", shorts: "#1d1d1d", socks: "#2bb3a0" }
        : {}),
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
  const view =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("view")
      : null;
  // "dekat" = close-up kepala pemain kedua (untuk memeriksa wajah & rambut).
  const closeX = (1 - (MODES.length - 1) / 2) * 1.3;
  const camera =
    view === "kiper"
      ? ([0, 1.5, 10.5] as const)
      : view === "gerak"
        ? ([0, 3.2, 9.5] as const)
        : view === "belakang"
          ? ([0, 1.6, -6.5] as const)
          : view === "dekat"
            ? ([closeX + 0.15, 1.72, 0.9] as const)
            : ([0, 1.5, 6.5] as const);
  if (view === "potret") {
    return (
      <div className="fixed inset-0">
        <Canvas
          gl={{ alpha: true, preserveDrawingBuffer: true }}
          camera={{ position: [0.1, 1.12, 1.75], fov: 46 }}
          onCreated={({ camera }) => camera.lookAt(0, 1.42, 0)}
        >
          <ambientLight intensity={0.7} />
          <directionalLight position={[-3, 4, 3]} intensity={4} />
          <directionalLight
            position={[4, 2, -2]}
            intensity={3}
            color="#bcd8ff"
          />
          <Suspense fallback={null}>
            <Portrait />
          </Suspense>
        </Canvas>
      </div>
    );
  }
  const target =
    view === "dekat" ? ([closeX, 1.62, 0] as const) : ([0, 1, 0] as const);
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
          {view === "kiper" ? (
            REACHES.map((off, i) => (
              <Keeper key={off} off={off} x={(i - 2) * 2.3} />
            ))
          ) : view === "gerak" ? (
            <>
              {MOVES_TEST.map((m, i) => (
                <MoveTest key={m.label} index={i} />
              ))}
              <mesh position={[TEST_BALL.x, 0.11, TEST_BALL.z]}>
                <sphereGeometry args={[0.11, 20, 14]} />
                <meshStandardMaterial color="#ffffff" />
              </mesh>
            </>
          ) : (
            MODES.map((m, i) => (
              <Player
                key={m}
                mode={m}
                index={i}
                keeper={i === MODES.length - 1}
              />
            ))
          )}
        </Suspense>
        <OrbitControls target={[...target]} />
      </Canvas>
      <div className="pointer-events-none absolute left-3 top-3 font-mono text-xs text-white/80">
        {(view === "gerak" ? MOVES_TEST.map((m) => m.label) : MODES).join(
          " · ",
        )}{" "}
        (kiri ke kanan dari sudut kamera depan)
      </div>
    </div>
  );
}
