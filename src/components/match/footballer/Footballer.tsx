"use client";

// Pemain 3D realistis: avatar Microsoft Rocketbox (MIT) dengan rekaman gerak manusia asli.
// Satu badan dipakai bersama; kepala, seragam, dan sepatu berbeda tiap pemain.
// Tendangan dan kuda-kuda kiper ditambahkan dengan memutar tulang di atas rekaman gerak.

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import {
  type AnimationClip,
  type Bone,
  DoubleSide,
  type Group,
  type Mesh,
  MeshStandardMaterial,
  type Object3D,
  type SkinnedMesh,
  type Texture,
  Vector3,
} from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { type Appearance, HEADS_WITH_HAIR } from "./appearance";
import { type KitLook, makeKitTexture } from "./kit";
import {
  aimBone,
  MOTION_URL,
  playAll,
  PLAYER_URL,
  rotateBoneWorld,
  usePeopleTextures,
} from "./people";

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
  /** Kiper: detik sejak mulai mengejar tembakan (Infinity = tidak), dan titik dunia yang dikejar. */
  save?: { since: number; x: number; y: number; z: number };
  /** Kiper: 0..1 mendekap bola. */
  holding?: number;
  /** Laju animasi tubuh: 1 normal, <1 gerak lambat, 0 berhenti. */
  timeScale?: number;
  /** Posisi bola (untuk menoleh dan berlari mundur sambil menghadap bola). */
  ball?: { x: number; z: number };
  /** Pemain ini sedang membawa bola. */
  hasBall?: boolean;
}

export interface FootballerDriver {
  read(out: FootballerSample): void;
}

const CHEERS = ["sorak1", "sorak2", "sorak3"];
const MOVES = ["diam", "jalan", "jogging", "sprint", ...CHEERS];

/** Tulang yang diputar kode di atas rekaman gerak. */
const POSED = [
  "Spine",
  "Spine1",
  "Neck",
  ...["L", "R"].flatMap((s) =>
    ["Hand", "Thigh", "Calf", "Foot", "UpperArm", "Forearm"].map(
      (b) => `${s}_${b}`,
    ),
  ),
];

function buildRig(
  source: Object3D,
  clips: AnimationClip[],
  look: FootballerLook,
  tex: { normal: Texture; head: Texture; headNormal: Texture; hair?: Texture },
) {
  const root = cloneSkinned(source);
  const { appearance: a } = look;
  const kit = makeKitTexture({ ...look, skin: a.skin, boots: a.boots });
  const materials: Record<string, MeshStandardMaterial> = {
    badan: new MeshStandardMaterial({
      map: kit,
      normalMap: tex.normal,
      roughness: 0.72,
    }),
    [`kepala${a.head}`]: new MeshStandardMaterial({
      map: tex.head,
      normalMap: tex.headNormal,
      roughness: 0.58,
    }),
  };
  if (tex.hair)
    materials[`rambut${a.head}`] = new MeshStandardMaterial({
      map: tex.hair,
      alphaTest: 0.4,
      side: DoubleSide,
      roughness: 0.7,
    });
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
/** Lari mundur hanya sampai kecepatan ini (m/s); lebih cepat dari itu pemain berbalik dan berlari. */
const BACK_MAX = 3.2;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Sama dengan SAVE_TIME di simView: satu aksi penyelamatan sampai berdiri lagi. */
const SAVE_TIME = 1.35;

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
    return [
      0.6 * amp - 1.75 * amp * Math.sin(k * (Math.PI / 2)),
      1.25 * (1 - k),
    ]; // sapuan ke depan
  }
  const k = (p - 0.62) / 0.38;
  return [-1.15 * amp * (1 - k) ** 2, 0]; // kembali
}

/** Tahap penyelamatan: melompat, meregang, jatuh, lalu bangun. Mengembalikan 0..1 = seberapa jauh terentang. */
function saveCurve(t: number): number {
  if (t < 0.3) return Math.sin((t / 0.3) * (Math.PI / 2));
  if (t < 0.8) return 1;
  return Math.max(
    0,
    1 - ((t - 0.8) / 0.55) ** 2 * (3 - 2 * ((t - 0.8) / 0.55)),
  );
}

const side = new Vector3();
const ballAt = new Vector3();
const chest = new Vector3();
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
  const tilt = useRef<Group>(null);
  const rig = useMemo(
    () =>
      buildRig(model.scene, motion.animations, look, {
        normal,
        head,
        headNormal,
        hair,
      }),
    [model, motion, look, normal, head, headNormal, hair],
  );
  useEffect(() => () => rig.dispose(), [rig]);

  const state = useRef({
    sample: {
      x: 0,
      z: 0,
      facing: 0,
      speed: 0,
      sinceKick: Infinity,
      kickFoot: "kanan",
      kickPower: 0,
      celebrating: false,
    } as FootballerSample,
    facing: 0,
    lean: 0,
    backward: false,
    twist: 0,
    ready: 0,
    weights: Object.fromEntries(
      MOVES.map((m) => [m, m === "diam" ? 1 : 0]),
    ) as Record<string, number>,
  });

  useFrame((_, dt) => {
    const g = group.current;
    const body = tilt.current;
    if (!g || !body) return;
    const st = state.current;
    const s = st.sample;
    driverRef.current.read(s);

    g.position.set(s.x, 0, s.z);

    // Ke mana badan menghadap. Simulasi selalu menghadap arah lari; pemain sungguhan yang menjauhi bola
    // dengan pelan justru berlari mundur sambil tetap menghadap bola, dan menoleh ke bola saat berlari.
    let face = s.facing;
    let lookAt = 0;
    const watching =
      s.ball &&
      !look.keeper &&
      !s.celebrating &&
      !s.hasBall &&
      s.sinceKick > KICK_TIME;
    if (watching) {
      const bx = s.ball!.x - s.x;
      const bz = s.ball!.z - s.z;
      const dist = Math.hypot(bx, bz);
      const toBall = Math.atan2(bz, bx);
      const away = Math.abs(wrap(toBall - s.facing));
      st.backward = st.backward
        ? away > 1.75 && s.speed < BACK_MAX + 0.4 && dist < 22
        : away > 2.2 && s.speed > 0.4 && s.speed < BACK_MAX && dist < 20;
      if (st.backward) face = wrap(s.facing + Math.PI);
      else if (s.speed < 0.4) face = toBall; // berdiri: menghadap bola
      lookAt =
        dist < 26 ? Math.max(-1.2, Math.min(1.2, wrap(toBall - face))) : 0;
    } else st.backward = false;
    st.twist += (lookAt - st.twist) * Math.min(1, dt * 5);

    // Model menghadap +z; sudut simulasi diukur dari +x.
    const want = Math.atan2(Math.cos(face), Math.sin(face));
    let diff = want - st.facing;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const turn = diff * Math.min(1, dt * 10);
    st.facing += turn;
    g.rotation.y = st.facing;

    // Campuran gerak menurut kecepatan: diam → jalan → jogging → sprint.
    const target: Record<string, number> = {};
    if (s.celebrating) target[rig.cheer] = 1;
    else {
      const stops: [string, number][] = [
        ["diam", 0.15],
        ["jalan", WALK],
        ["jogging", JOG],
        ["sprint", SPRINT],
      ];
      let i = 0;
      while (i < stops.length - 2 && s.speed > stops[i + 1][1]) i++;
      const k = Math.max(
        0,
        Math.min(1, (s.speed - stops[i][1]) / (stops[i + 1][1] - stops[i][1])),
      );
      target[stops[i][0]] = 1 - k;
      target[stops[i + 1][0]] = k;
    }
    const blend = Math.min(1, dt * 8);
    for (const name of MOVES) {
      st.weights[name] += ((target[name] ?? 0) - st.weights[name]) * blend;
      rig.actions[name]?.setEffectiveWeight(st.weights[name]);
    }
    // Irama langkah mengikuti kecepatan lari agar kaki tidak "meluncur".
    const pace = (v: number, lo: number, hi: number) =>
      Math.max(lo, Math.min(hi, s.speed / v));
    // Berlari mundur: rekaman jalan dan jogging diputar terbalik.
    const dir = st.backward ? -1 : 1;
    rig.actions.jalan?.setEffectiveTimeScale(dir * pace(WALK, 0.7, 1.7));
    rig.actions.jogging?.setEffectiveTimeScale(dir * pace(JOG, 0.75, 1.5));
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
    const lean =
      dt > 0 ? Math.max(-0.3, Math.min(0.3, (-turn / dt) * s.speed * 0.02)) : 0;
    st.lean += (lean - st.lean) * Math.min(1, dt * 6);
    rotateBoneWorld(rig.bone("Spine"), front, st.lean);
    // Menoleh ke bola: badan atas sedikit, kepala lebih banyak (sudut simulasi positif = putar ke kanan, sumbu y negatif).
    if (Math.abs(st.twist) > 0.01) {
      rotateBoneWorld(rig.bone("Spine1"), up, -st.twist * 0.35);
      rotateBoneWorld(rig.bone("Neck"), up, -st.twist * 0.45);
    }

    // Kuda-kuda kiper: lutut ditekuk, badan condong, tangan siap di depan.
    const ready = look.keeper && !s.celebrating && s.speed < 2.5 ? 1 : 0;
    st.ready += (ready - st.ready) * Math.min(1, dt * 5);
    const c = st.ready;
    g.position.y = -0.085 * c;
    if (c > 0.02) {
      rotateBoneWorld(rig.bone("Spine"), side, 0.3 * c);
      rotateBoneWorld(rig.bone("Neck"), side, -0.25 * c);
      for (const [b, out] of [
        ["L", 1],
        ["R", -1],
      ] as const) {
        rotateBoneWorld(rig.bone(`${b}_Thigh`), front, 0.16 * out * c);
        rotateBoneWorld(rig.bone(`${b}_Thigh`), side, -0.5 * c);
        rotateBoneWorld(rig.bone(`${b}_Calf`), side, 0.85 * c);
        rotateBoneWorld(rig.bone(`${b}_Foot`), side, -0.35 * c);
        rotateBoneWorld(rig.bone(`${b}_UpperArm`), front, 0.35 * out * c);
        rotateBoneWorld(rig.bone(`${b}_UpperArm`), side, -0.35 * c);
        rotateBoneWorld(rig.bone(`${b}_Forearm`), side, -0.9 * c);
      }
    }

    // Penyelamatan: badan rebah ke arah bola dan kedua tangan mengejar posisi bola yang sebenarnya.
    const save =
      s.save && s.save.since < SAVE_TIME && !s.celebrating ? s.save : null;
    const stretch = save ? saveCurve(save.since) : 0;
    if (save) {
      ballAt.set(save.x - s.x, 0, save.z - s.z);
      // Jarak menyamping bola dari badan, dalam sudut pandang kiper (+ = sisi kirinya).
      const off = Math.max(-1.7, Math.min(1.7, ballAt.dot(side)));
      const far = Math.max(0, Math.min(1, (Math.abs(off) - 0.25) / 0.75));
      const dir = Math.sign(off) || 1;
      const air =
        save.since < 0.55 ? Math.sin((save.since / 0.55) * Math.PI) : 0;
      body.rotation.z = -dir * 1.28 * far * stretch;
      // Badan digeser supaya bahunya, bukan kakinya, yang sampai lebih dulu ke bola.
      body.position.set(
        dir * (Math.abs(off) - 0.5 - 1.15 * far) * far * stretch,
        (0.2 * far + 0.12) * air + 0.13 * far * stretch,
        0,
      );
      g.updateMatrixWorld(true);
      const bend = far * stretch;
      rotateBoneWorld(
        rig.bone(`${dir > 0 ? "L" : "R"}_Thigh`),
        side,
        -0.55 * bend,
      );
      rotateBoneWorld(
        rig.bone(`${dir > 0 ? "L" : "R"}_Calf`),
        side,
        0.9 * bend,
      );
      rotateBoneWorld(
        rig.bone(`${dir > 0 ? "R" : "L"}_Thigh`),
        front,
        -dir * 0.25 * bend,
      );
      ballAt.set(save.x, save.y, save.z).addScaledVector(front, 0.12);
    } else {
      body.rotation.z = 0;
      body.position.set(0, 0, 0);
    }
    const hold = look.keeper ? (s.holding ?? 0) : 0;
    if (hold > 0.05) {
      // Mendekap bola di depan dada (bolanya digambar di titik yang sama oleh Ball3D).
      const spine = rig.bone("Spine2");
      if (spine)
        chest
          .setFromMatrixPosition(spine.matrixWorld)
          .addScaledVector(front, 0.34);
      ballAt.lerp(
        chest,
        save ? Math.min(1, Math.max(0, (save.since - 0.7) / 0.45)) : 1,
      );
    }
    const reach = Math.max(stretch, hold);
    if (reach > 0.02) {
      for (const b of ["L", "R"]) {
        aimBone(
          rig.bone(`${b}_UpperArm`),
          rig.bone(`${b}_Forearm`),
          ballAt,
          reach * 0.92,
        );
        aimBone(rig.bone(`${b}_Forearm`), rig.bone(`${b}_Hand`), ballAt, reach);
      }
    }

    // Tendangan: paha & betis kaki penendang, diimbangi putaran badan dan ayunan lengan.
    // Sentuhan menggiring: gerak tendangan yang lebih cepat dan jauh lebih kecil.
    const touch = s.kickPower < 0.2;
    const kickT = touch ? s.sinceKick * 1.6 : s.sinceKick;
    if (kickT < KICK_TIME && !s.celebrating) {
      const [thighFull, calfFull] = kickCurve(kickT, s.kickPower);
      const [thigh, calf] = touch
        ? [thighFull * 0.38, calfFull * 0.5]
        : [thighFull, calfFull];
      const [leg, arm, dir] =
        s.kickFoot === "kanan"
          ? (["R", "L", 1] as const)
          : (["L", "R", -1] as const);
      rotateBoneWorld(rig.bone("Spine1"), up, thigh * 0.35 * dir);
      rotateBoneWorld(
        rig.bone("Spine"),
        side,
        thigh > 0 ? -0.12 * thigh : -0.1 * thigh,
      );
      rotateBoneWorld(
        rig.bone(`${arm}_UpperArm`),
        front,
        0.7 * dir * Math.min(1, Math.abs(thigh) * 1.5),
      );
      rotateBoneWorld(rig.bone(`${leg}_Thigh`), side, thigh);
      rotateBoneWorld(rig.bone(`${leg}_Calf`), side, calf);
    }
  });

  return (
    <group ref={group}>
      <group ref={tilt}>
        <primitive object={rig.root} />
      </group>
    </group>
  );
}
