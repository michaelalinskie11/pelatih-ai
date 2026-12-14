"use client";

// Pemain 3D realistis: avatar Microsoft Rocketbox (MIT) dengan rekaman gerak manusia asli.
// Satu badan dipakai bersama; kepala, seragam, dan sepatu berbeda tiap pemain.
// Tendangan dan kuda-kuda kiper ditambahkan dengan memutar tulang di atas rekaman gerak.

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { type AnimationClip, type Bone, DoubleSide, type Group, type Mesh, MeshStandardMaterial, type Object3D, type SkinnedMesh, type Texture, Vector3 } from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { type Appearance, HEADS_WITH_HAIR } from "./appearance";
import { type KitLook, makeKitTexture } from "./kit";
import { MOTION_URL, playAll, PLAYER_URL, rotateBoneWorld, usePeopleTextures } from "./people";

export interface FootballerLook extends Omit<KitLook, "skin" | "boots"> {
  appearance: Appearance;
}

/** Keadaan pemain yang dibaca setiap frame (dari simulasi atau dari halaman uji). */
export interface FootballerSample {
  x: number;
  z: number;
  /** Arah hadap dalam radian (sudut simulasi: 0 = sumbu +x). */
  facing: number;
  speed: number;
  /** Detik sejak tendangan terakhir (Infinity jika belum pernah). */
  sinceKick: number;
  kickFoot: "kanan" | "kiri";
  kickPower: number;
  celebrating: boolean;
  /** Laju animasi tubuh: 1 normal, <1 gerak lambat, 0 berhenti. */
  timeScale?: number;
}

export interface FootballerDriver {
  read(out: FootballerSample): void;
}

const CHEERS = ["sorak1", "sorak2", "sorak3"];
const MOVES = ["diam", "jalan", "jogging", "sprint", ...CHEERS];

/** Tulang yang diputar kode di atas rekaman gerak. */
const POSED = ["Spine", "Spine1", "Neck", ...["L", "R"].flatMap((s) => ["Thigh", "Calf", "Foot", "UpperArm", "Forearm"].map((b) => `${s}_${b}`))];

function buildRig(source: Object3D, clips: AnimationClip[], look: FootballerLook, tex: { normal: Texture; head: Texture; headNormal: Texture; hair?: Texture }) {
  const root = cloneSkinned(source);
  const { appearance: a } = look;
  const kit = makeKitTexture({ ...look, skin: a.skin, boots: a.boots });
  const materials: Record<string, MeshStandardMaterial> = {
    badan: new MeshStandardMaterial({ map: kit, normalMap: tex.normal, roughness: 0.72 }),
    [`kepala${a.head}`]: new MeshStandardMaterial({ map: tex.head, normalMap: tex.headNormal, roughness: 0.58 }),
  };
  if (tex.hair) materials[`rambut${a.head}`] = new MeshStandardMaterial({ map: tex.hair, alphaTest: 0.4, side: DoubleSide, roughness: 0.7 });
  const bones = new Map<string, Bone>();
  const drop: Object3D[] = [];
  root.traverse((o) => {
    if ((o as Bone).isBone) bones.set(o.name, o as Bone);
    if (!(o as Mesh).isMesh) return;
    const mat = materials[o.name];
    if (!mat) return void drop.push(o);
    const m = o as SkinnedMesh;
    m.material = mat;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false; // batas model dihitung dari pose awal, bukan pose berlari
  });
  for (const o of drop) o.removeFromParent();
  root.scale.setScalar(a.height);

  const pick = (n: number) => ((look.number * 7 + a.head * 3) % n) / n;
  const { mixer, actions } = playAll(root, clips, MOVES, "diam", pick(11));
  const posed = POSED.flatMap((n) => {
    const bone = bones.get(`Bip01_${n}`);
    return bone ? [{ bone, clean: bone.quaternion.clone() }] : [];
  });
  return {
    root,
    mixer,
    actions,
    posed,
    cheer: CHEERS[(look.number + a.head) % CHEERS.length],
    bone: (name: string) => bones.get(`Bip01_${name}`),
    // Catatan: jangan hentikan mixer di sini. Di mode pengembangan React (StrictMode) efek
    // dibersihkan lalu dipasang ulang dengan rig yang sama; menghentikan animasi membuat
    // pemain membeku dalam pose awal. Material yang di-dispose otomatis diunggah ulang.
    dispose: () => {
      kit.dispose();
      for (const m of Object.values(materials)) m.dispose();
    },
  };
}

// Kecepatan asli rekaman gerak (m/s), untuk menyamakan langkah kaki dengan kecepatan sebenarnya.
const WALK = 1.4;
const JOG = 3.07;
const SPRINT = 5.84;
const KICK_TIME = 0.46;

/** Kurva tendangan: ayun ke belakang, sapuan ke depan, lalu kembali. Mengembalikan [paha, betis]. */
function kickCurve(t: number, power: number): [number, number] {
  const p = t / KICK_TIME;
  if (p >= 1) return [0, 0];
  const amp = 0.65 + power * 0.45;
  if (p < 0.35) {
    const k = Math.sin((p / 0.35) * (Math.PI / 2));
    return [0.6 * amp * k, 1.25 * k]; // tarik ke belakang, lutut ditekuk
  }
  if (p < 0.62) {
    const k = (p - 0.35) / 0.27;
    return [0.6 * amp - 1.75 * amp * Math.sin(k * (Math.PI / 2)), 1.25 * (1 - k)]; // sapuan ke depan
  }
  const k = (p - 0.62) / 0.38;
  return [-1.15 * amp * (1 - k) ** 2, 0]; // kembali
}

const side = new Vector3();
const up = new Vector3(0, 1, 0);
const front = new Vector3();

interface Props {
  look: FootballerLook;
  driverRef: RefObject<FootballerDriver>;
}

export default function Footballer({ look, driverRef }: Props) {
  const model = useGLTF(PLAYER_URL);
  const motion = useGLTF(MOTION_URL);
  const h = look.appearance.head;
  const names = ["seragam-normal", `kepala${h}`, `kepala${h}-normal`];
  if (HEADS_WITH_HAIR.has(h)) names.push(`rambut${h}`);
  const [normal, head, headNormal, hair] = usePeopleTextures(names);
  const group = useRef<Group>(null);
  const rig = useMemo(() => buildRig(model.scene, motion.animations, look, { normal, head, headNormal, hair }), [model, motion, look, normal, head, headNormal, hair]);
  useEffect(() => () => rig.dispose(), [rig]);

  const state = useRef({
    sample: { x: 0, z: 0, facing: 0, speed: 0, sinceKick: Infinity, kickFoot: "kanan", kickPower: 0, celebrating: false } as FootballerSample,
    facing: 0,
    lean: 0,
    ready: 0,
    weights: Object.fromEntries(MOVES.map((m) => [m, m === "diam" ? 1 : 0])) as Record<string, number>,
  });

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const st = state.current;
    const s = st.sample;
    driverRef.current.read(s);

    g.position.set(s.x, 0, s.z);
    // Model menghadap +z; sudut simulasi diukur dari +x.
    const want = Math.atan2(Math.cos(s.facing), Math.sin(s.facing));
    let diff = want - st.facing;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const turn = diff * Math.min(1, dt * 10);
    st.facing += turn;
    g.rotation.y = st.facing;

    // Campuran gerak menurut kecepatan: diam → jalan → jogging → sprint.
    const target: Record<string, number> = {};
    if (s.celebrating) target[rig.cheer] = 1;
    else {
      const stops: [string, number][] = [["diam", 0.15], ["jalan", WALK], ["jogging", JOG], ["sprint", SPRINT]];
      let i = 0;
      while (i < stops.length - 2 && s.speed > stops[i + 1][1]) i++;
      const k = Math.max(0, Math.min(1, (s.speed - stops[i][1]) / (stops[i + 1][1] - stops[i][1])));
      target[stops[i][0]] = 1 - k;
      target[stops[i + 1][0]] = k;
    }
    const blend = Math.min(1, dt * 8);
    for (const name of MOVES) {
      st.weights[name] += ((target[name] ?? 0) - st.weights[name]) * blend;
      rig.actions[name]?.setEffectiveWeight(st.weights[name]);
    }
    // Irama langkah mengikuti kecepatan lari agar kaki tidak "meluncur".
    const pace = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, s.speed / v));
    rig.actions.jalan?.setEffectiveTimeScale(pace(WALK, 0.7, 1.7));
    rig.actions.jogging?.setEffectiveTimeScale(pace(JOG, 0.75, 1.5));
    rig.actions.sprint?.setEffectiveTimeScale(pace(SPRINT, 0.75, 1.3));
    // Buang putaran tulang tambahan dari frame lalu: mixer tidak menulis ulang tulang yang rekamannya diam,
    // sehingga tanpa ini putarannya menumpuk terus.
    for (const p of rig.posed) p.bone.quaternion.copy(p.clean);
    rig.mixer.update(dt * (s.timeScale ?? 1));
    for (const p of rig.posed) p.clean.copy(p.bone.quaternion);
    g.updateMatrixWorld(true);
    side.set(1, 0, 0).applyQuaternion(g.quaternion);
    front.set(0, 0, 1).applyQuaternion(g.quaternion);

    // Badan miring ke dalam saat berbelok kencang.
    const lean = dt > 0 ? Math.max(-0.3, Math.min(0.3, (-turn / dt) * s.speed * 0.02)) : 0;
    st.lean += (lean - st.lean) * Math.min(1, dt * 6);
    rotateBoneWorld(rig.bone("Spine"), front, st.lean);

    // Kuda-kuda kiper: lutut ditekuk, badan condong, tangan siap di depan.
    const ready = look.keeper && !s.celebrating && s.speed < 2.5 ? 1 : 0;
    st.ready += (ready - st.ready) * Math.min(1, dt * 5);
    const c = st.ready;
    g.position.y = -0.085 * c;
    if (c > 0.02) {
      rotateBoneWorld(rig.bone("Spine"), side, 0.3 * c);
      rotateBoneWorld(rig.bone("Neck"), side, -0.25 * c);
      for (const [b, out] of [["L", 1], ["R", -1]] as const) {
        rotateBoneWorld(rig.bone(`${b}_Thigh`), front, 0.16 * out * c);
        rotateBoneWorld(rig.bone(`${b}_Thigh`), side, -0.5 * c);
        rotateBoneWorld(rig.bone(`${b}_Calf`), side, 0.85 * c);
        rotateBoneWorld(rig.bone(`${b}_Foot`), side, -0.35 * c);
        rotateBoneWorld(rig.bone(`${b}_UpperArm`), front, 0.35 * out * c);
        rotateBoneWorld(rig.bone(`${b}_UpperArm`), side, -0.35 * c);
        rotateBoneWorld(rig.bone(`${b}_Forearm`), side, -0.9 * c);
      }
    }

    // Tendangan: paha & betis kaki penendang, diimbangi putaran badan dan ayunan lengan.
    if (s.sinceKick < KICK_TIME && !s.celebrating) {
      const [thigh, calf] = kickCurve(s.sinceKick, s.kickPower);
      const [leg, arm, dir] = s.kickFoot === "kanan" ? (["R", "L", 1] as const) : (["L", "R", -1] as const);
      rotateBoneWorld(rig.bone("Spine1"), up, thigh * 0.35 * dir);
      rotateBoneWorld(rig.bone("Spine"), side, thigh > 0 ? -0.12 * thigh : -0.1 * thigh);
      rotateBoneWorld(rig.bone(`${arm}_UpperArm`), front, 0.7 * dir * Math.min(1, Math.abs(thigh) * 1.5));
      rotateBoneWorld(rig.bone(`${leg}_Thigh`), side, thigh);
      rotateBoneWorld(rig.bone(`${leg}_Calf`), side, calf);
    }
  });

  return (
    <group ref={group}>
      <primitive object={rig.root} />
    </group>
  );
}
