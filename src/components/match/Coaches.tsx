"use client";

// Dua pelatih di area teknis. Gerakannya mengikuti laga: memberi instruksi saat menyerang,
// gusar saat tertinggal, dan bersorak saat timnya mencetak gol.

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { type Bone, Color, DoubleSide, type Group, MeshStandardMaterial, type Object3D, Quaternion, type SkinnedMesh, Vector3 } from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { HALF_WIDTH } from "@/sim/constants";
import type { TeamId } from "@/sim/types";
import type { Cheer } from "./Crowd";
import { COACH_URL, MOTION_URL, playAll, rotateBoneWorld, usePeopleTextures } from "./footballer/people";
import type { SimView } from "./simView";

const MOVES = ["gusar", "instruksi", "marah", "tepuk", "sorak3"];
const side = new Vector3(0, 1, 0);

function Coach({ model, team, x, shoutRef, viewRef, cheerRef }: { model: number; team: TeamId; x: number; shoutRef?: RefObject<number>; viewRef: RefObject<SimView>; cheerRef: RefObject<Cheer> }) {
  const gltf = useGLTF(COACH_URL);
  const motion = useGLTF(MOTION_URL);
  const [body, normal, head] = usePeopleTextures([`pelatih${model}-badan`, `pelatih${model}-badan-normal`, `pelatih${model}-kepala`]);
  const group = useRef<Group>(null);

  const rig = useMemo(() => {
    // Nama tulang dinomori ulang oleh pemuat glTF karena ada tiga kerangka; kembalikan ke nama asli.
    const root = cloneSkinned(gltf.scene.children[model]) as Object3D;
    const mats = [new MeshStandardMaterial({ map: body, normalMap: normal, roughness: 0.8 }), new MeshStandardMaterial({ map: head, roughness: 0.55 })];
    let neck: Bone | undefined;
    root.traverse((o) => {
      if ((o as Bone).isBone && typeof o.userData.name === "string") o.name = o.userData.name;
      if (o.name === "Bip01_Neck") neck = o as Bone;
      if (!(o as SkinnedMesh).isSkinnedMesh) return;
      const m = o as SkinnedMesh;
      m.material = mats[o.name.startsWith("kepala") ? 1 : 0];
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
    });
    return { root, neck, ...playAll(root, motion.animations, MOVES, "gusar", team === "home" ? 0.2 : 0.65), dispose: () => mats.forEach((m) => m.dispose()) };
  }, [gltf, motion, model, body, normal, head, team]);
  useEffect(() => () => rig.dispose(), [rig]);

  const state = useRef({ weights: Object.fromEntries(MOVES.map((m) => [m, m === "gusar" ? 1 : 0])) as Record<string, number>, mood: "gusar", hold: 0, clean: new Quaternion() });
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const st = state.current;
    const view = viewRef.current;
    const s = view.state;
    const other: TeamId = team === "home" ? "away" : "home";
    const ball = view.ballPos();
    st.hold -= dt;
    if (shoutRef && performance.now() - shoutRef.current < 3200) {
      // Pelatihmu meneriakkan instruksi yang baru kamu berikan.
      st.mood = "instruksi";
      st.hold = 1.5;
    } else if (cheerRef.current[team] > 0.55) {
      st.mood = "sorak3";
      st.hold = 2.5;
    } else if (cheerRef.current[other] > 0.55) {
      st.mood = "marah";
      st.hold = 4;
    } else if (st.hold <= 0) {
      const owner = s.players.find((p) => p.id === s.ball.owner);
      const behind = s.stats[team].goals < s.stats[other].goals;
      st.mood = owner?.team === team ? (behind ? "instruksi" : "tepuk") : behind ? "marah" : "instruksi";
      if (Math.random() < 0.4) st.mood = "gusar";
      st.hold = 5 + Math.random() * 5;
    }
    for (const m of MOVES) {
      st.weights[m] += ((m === st.mood ? 1 : 0) - st.weights[m]) * Math.min(1, dt * 3);
      rig.actions[m]?.setEffectiveWeight(st.weights[m]);
    }
    if (rig.neck) rig.neck.quaternion.copy(st.clean); // buang tolehan frame lalu agar tidak menumpuk
    rig.mixer.update(dt * view.timeScale);
    if (rig.neck) st.clean.copy(rig.neck.quaternion);
    // Badan menghadap permainan, kepala mengikuti bola.
    const want = Math.atan2(ball.x - g.position.x, ball.y - g.position.z);
    g.rotation.y += (want * 0.65 - g.rotation.y) * Math.min(1, dt * 1.5);
    rotateBoneWorld(rig.neck, side, Math.max(-0.6, Math.min(0.6, want - g.rotation.y)) * 0.6);
  });

  return (
    <group ref={group} position={[x, 0.3, -(HALF_WIDTH + 1.35)]}>
      <primitive object={rig.root} />
    </group>
  );
}

/** Panggung rendah, bangku cadangan, dan kanopi kaca untuk kedua tim. */
function TechnicalArea({ neon, bench }: { neon: [string, string]; bench: number }) {
  const z = -(HALF_WIDTH + 1.35);
  return (
    <group>
      {([-1, 1] as const).map((s, i) => (
        <group key={s} position={[s * 4.95, 0, 0]}>
          <mesh position={[0, 0.15, z]} receiveShadow>
            <boxGeometry args={[6.4, 0.3, 1.9]} />
            <meshStandardMaterial color="#10151f" roughness={0.45} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0.305, z + 0.93]}>
            <boxGeometry args={[6.4, 0.02, 0.05]} />
            <meshBasicMaterial color={new Color(neon[i]).multiplyScalar(3)} toneMapped={false} />
          </mesh>
          {/* Bangku berlapis */}
          {[0, 1, 2, 3, 4].map((k) => (
            <group key={k} position={[(k - 2) * 0.95, bench, z - 1.95]}>
              <mesh position={[0, 0.2, 0]}>
                <boxGeometry args={[0.12, 0.4, 0.4]} />
                <meshStandardMaterial color="#0d1119" metalness={0.6} roughness={0.4} />
              </mesh>
              <mesh position={[0, 0.42, 0]} castShadow>
                <boxGeometry args={[0.62, 0.12, 0.55]} />
                <meshStandardMaterial color="#161b26" roughness={0.6} />
              </mesh>
              <mesh position={[0, 0.85, -0.26]} rotation={[-0.14, 0, 0]} castShadow>
                <boxGeometry args={[0.62, 0.9, 0.1]} />
                <meshStandardMaterial color="#1f2635" roughness={0.6} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, bench + 0.15, z - 1.95]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[1.75, 1.75, 5.6, 24, 1, true, Math.PI * 0.95, Math.PI * 0.62]} />
            <meshStandardMaterial color="#9fc4e8" transparent opacity={0.16} roughness={0.05} metalness={0.2} side={DoubleSide} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Posisi pelatih di sepanjang garis; dipakai juga oleh kamera Pelatih. */
export const COACH_X: Record<TeamId, number> = { home: -3.4, away: 3.4 };

export default function Coaches({ shouts, viewRef, cheerRef, neon, bench }: { shouts: Record<TeamId, RefObject<number>>; viewRef: RefObject<SimView>; cheerRef: RefObject<Cheer>; neon: [string, string]; /** Tinggi lantai bangku cadangan. */ bench: number }) {
  return (
    <group>
      <TechnicalArea neon={neon} bench={bench} />
      <Coach model={0} team="home" x={COACH_X.home} shoutRef={shouts.home} viewRef={viewRef} cheerRef={cheerRef} />
      <Coach model={2} team="away" x={COACH_X.away} shoutRef={shouts.away} viewRef={viewRef} cheerRef={cheerRef} />
    </group>
  );
}

useGLTF.preload(COACH_URL);
