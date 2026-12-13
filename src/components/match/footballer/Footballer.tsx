"use client";

// Pemain 3D berbasis model CC0 Quaternius (lihat public/models/CREDITS.md).
// Model asli adalah manekin polos: warna jersey diberikan per titik berdasarkan tulang,
// wajah/rambut/nomor ditempel ke tulang, dan tendangan dibuat dengan memutar tulang kaki.

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import {
  type AnimationAction,
  AnimationMixer,
  Box3,
  type Bone,
  BufferAttribute,
  CanvasTexture,
  Color,
  type Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  BoxGeometry,
  type SkinnedMesh,
  SRGBColorSpace,
  Vector3,
} from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { type Appearance, drawFace } from "./appearance";

export const MODEL_URL = "/models/footballer.glb";

export interface FootballerLook {
  shirt: string;
  shorts: string;
  socks: string;
  boots: string;
  keeper: boolean;
  gloves: string;
  number: number;
  numberColor: string;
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

// ---------------------------------------------------------------------------
// Pewarnaan per bagian tubuh
// ---------------------------------------------------------------------------

type Region = "skin" | "shirt" | "shorts" | "socks" | "boots" | "gloves";

function regionFor(bone: string, pos: Vector3, keeper: boolean): Region {
  const b = bone.toLowerCase();
  if (/^(index|middle|pinky|ring|thumb)|^hand/.test(b)) return keeper ? "gloves" : "skin";
  if (b.startsWith("lowerarm")) return keeper ? "shirt" : "skin";
  if (b.startsWith("upperarm")) return keeper || Math.abs(pos.x) < 0.42 ? "shirt" : "skin";
  if (b.startsWith("spine") || b.startsWith("clavicle")) return "shirt";
  if (b === "pelvis" || b === "root") return "shorts";
  if (b.startsWith("thigh")) return pos.y > 0.6 ? "shorts" : "skin";
  if (b.startsWith("calf")) return pos.y < 0.44 ? "socks" : "skin";
  if (b.startsWith("foot") || b.startsWith("ball")) return "boots";
  return "skin"; // kepala, leher
}

function paint(mesh: SkinnedMesh, look: FootballerLook) {
  const geo = mesh.geometry.clone();
  mesh.geometry = geo;
  const pos = geo.getAttribute("position");
  const idx = geo.getAttribute("skinIndex");
  const w = geo.getAttribute("skinWeight");
  const bones = mesh.skeleton.bones;
  const colors = new Float32Array(pos.count * 3);
  const palette: Record<Region, Color> = {
    skin: new Color(look.appearance.skin),
    shirt: new Color(look.shirt),
    shorts: new Color(look.shorts),
    socks: new Color(look.socks),
    boots: new Color(look.boots),
    gloves: new Color(look.gloves),
  };
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    let best = 0;
    let bestW = -1;
    for (let k = 0; k < 4; k++) {
      const wk = w.getComponent(i, k);
      if (wk > bestW) {
        bestW = wk;
        best = idx.getComponent(i, k);
      }
    }
    v.fromBufferAttribute(pos, i);
    const c = palette[regionFor(bones[best]?.name ?? "", v, look.keeper)];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new BufferAttribute(colors, 3));
  mesh.material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
}

/** Batas (bounding box) titik-titik yang digerakkan tulang tertentu, dalam pose awal. */
function boundsOf(meshes: SkinnedMesh[], test: (bone: string) => boolean): Box3 {
  const box = new Box3();
  const v = new Vector3();
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute("position");
    const idx = mesh.geometry.getAttribute("skinIndex");
    const w = mesh.geometry.getAttribute("skinWeight");
    for (let i = 0; i < pos.count; i++) {
      for (let k = 0; k < 4; k++) {
        if (w.getComponent(i, k) > 0.5 && test(mesh.skeleton.bones[idx.getComponent(i, k)]?.name ?? "")) {
          box.expandByPoint(v.fromBufferAttribute(pos, i));
        }
      }
    }
  }
  return box;
}

// ---------------------------------------------------------------------------
// Rambut, wajah, nomor punggung
// ---------------------------------------------------------------------------

function hairMeshes(a: Appearance, head: Box3): Mesh[] {
  if (a.hair === "botak") return [];
  const size = head.getSize(new Vector3());
  const center = head.getCenter(new Vector3());
  const r = Math.max(size.x, size.z) / 2;
  const mat = new MeshStandardMaterial({ color: a.hairColor, roughness: 0.95 });
  const meshes: Mesh[] = [];
  const add = (geo: SphereGeometry | BoxGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, tilt = 0) => {
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.x = tilt;
    m.castShadow = true;
    meshes.push(m);
  };
  // Tudung rambut: bola yang berpusat di tengah kepala, sedikit lebih besar dari kepala,
  // hanya bagian atasnya (thetaLength). Dimiringkan ke belakang agar garis rambut tinggi
  // di dahi dan rendah di tengkuk (tidak seperti potongan mangkok / helm).
  const halfHeight = size.y / 2;
  const TILT_BACK = -0.26;
  // Kepala manekin tidak bulat sempurna: tudung dibuat ~8% lebih besar agar tonjolan
  // kepala tidak menembus rambut (sebelumnya terlihat sebagai bercak warna kulit).
  const SAFETY = 1.08;
  const cap = (grow: number, coverage: number) =>
    add(
      new SphereGeometry(r * grow * SAFETY, 18, 10, 0, Math.PI * 2, 0, Math.PI * coverage),
      center.x,
      center.y,
      center.z,
      1,
      (halfHeight / r) * 1.06,
      1,
      TILT_BACK,
    );

  switch (a.hair) {
    case "cepak":
      cap(1.04, 0.4);
      break;
    case "keriting":
      cap(1.18, 0.45);
      break;
    case "mohawk":
      add(new BoxGeometry(r * 0.32, r * 0.55, r * 1.9), center.x, head.max.y + r * 0.12, center.z - r * 0.1);
      break;
    case "gondrong":
      cap(1.07, 0.44);
      // Rambut panjang di tengkuk: bola lonjong, bukan kotak.
      add(new SphereGeometry(r * 0.95, 14, 10), center.x, center.y - halfHeight * 0.2, center.z - r * 0.45, 1, 1.15, 0.7);
      break;
    case "poni":
      cap(1.06, 0.4);
      add(new BoxGeometry(r * 1.5, r * 0.3, r * 0.35), center.x, center.y + halfHeight * 0.62, head.max.z - r * 0.12);
      break;
    case "cepol":
      cap(1.04, 0.4);
      add(new SphereGeometry(r * 0.4, 10, 8), center.x, head.max.y + r * 0.05, center.z - r * 0.55);
      break;
  }
  return meshes;
}

function canvasPlane(canvas: HTMLCanvasElement, width: number, height: number): Mesh {
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  const mat = new MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, depthWrite: false });
  return new Mesh(new PlaneGeometry(width, height), mat);
}

function numberCanvas(num: number, color: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.font = "bold 96px 'Barlow Condensed', 'Arial Narrow', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(num), 64, 70);
  return c;
}

// ---------------------------------------------------------------------------

interface Rig {
  root: Object3D;
  mixer: AnimationMixer;
  actions: Record<string, AnimationAction>;
  thigh: Record<"kanan" | "kiri", Bone | undefined>;
  calf: Record<"kanan" | "kiri", Bone | undefined>;
  dispose: () => void;
}

function buildRig(source: Object3D, clips: import("three").AnimationClip[], look: FootballerLook): Rig {
  const root = cloneSkinned(source);
  root.updateMatrixWorld(true);
  const meshes: SkinnedMesh[] = [];
  root.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o as SkinnedMesh);
  });
  for (const m of meshes) paint(m, look);

  const bone = (name: string) => meshes[0]?.skeleton.bones.find((b) => b.name === name);
  const head = bone("Head");
  const chest = bone("spine_03");

  // Kepala: ukur dari titik-titik yang digerakkan tulang kepala.
  const headBox = boundsOf(meshes, (b) => b === "Head");
  const headSize = headBox.getSize(new Vector3());
  const headCenter = headBox.getCenter(new Vector3());
  const extras: Mesh[] = [];
  if (head) {
    const face = canvasPlane(drawFace(look.appearance), headSize.x * 0.95, headSize.x * 0.95);
    face.position.set(headCenter.x, headCenter.y - headSize.y * 0.06, headBox.max.z + 0.004);
    extras.push(face);
    root.add(face);
    head.attach(face);
    for (const h of hairMeshes(look.appearance, headBox)) {
      extras.push(h);
      root.add(h);
      head.attach(h);
    }
  }
  if (chest) {
    const torso = boundsOf(meshes, (b) => b.startsWith("spine"));
    const num = canvasPlane(numberCanvas(look.number, look.numberColor), 0.26, 0.26);
    num.position.set(0, torso.min.y + (torso.max.y - torso.min.y) * 0.62, torso.min.z - 0.006);
    num.rotation.y = Math.PI;
    extras.push(num);
    root.add(num);
    chest.attach(num);
  }

  const mixer = new AnimationMixer(root);
  // Simpan aksi per nama. (mixer.existingAction("nama") mencari klip di root.animations,
  // yang kosong untuk model hasil clone, jadi tidak bisa dipakai.)
  const actions: Record<string, AnimationAction> = {};
  for (const clip of clips) {
    const action = mixer.clipAction(clip);
    action.play();
    action.setEffectiveWeight(clip.name === "Idle_Loop" ? 1 : 0);
    actions[clip.name] = action;
  }

  return {
    root,
    mixer,
    actions,
    thigh: { kanan: bone("thigh_r"), kiri: bone("thigh_l") },
    calf: { kanan: bone("calf_r"), kiri: bone("calf_l") },
    // Catatan: jangan hentikan mixer di sini. Di mode pengembangan React (StrictMode) efek
    // dibersihkan lalu dipasang ulang dengan rig yang sama; menghentikan animasi membuat
    // pemain membeku dalam pose T. Geometri/material yang di-dispose otomatis diunggah ulang.
    dispose: () => {
      for (const m of [...meshes, ...extras]) {
        m.geometry.dispose();
        const mat = m.material as MeshStandardMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
    },
  };
}

// Kecepatan alami animasi (m/s), untuk menyamakan langkah kaki dengan kecepatan sebenarnya.
const JOG_SPEED = 3.0;
const SPRINT_SPEED = 6.0;
const KICK_TIME = 0.42;

const tmpQ = new Quaternion();
const parentQ = new Quaternion();
const axis = new Vector3();

/** Putar tulang di sekitar sumbu DUNIA (tidak bergantung orientasi lokal tulang). */
function rotateBoneWorld(bone: Bone, worldAxis: Vector3, angle: number) {
  if (!bone.parent) return;
  bone.parent.getWorldQuaternion(parentQ);
  tmpQ.setFromAxisAngle(worldAxis, angle);
  // q_lokal_baru = inv(parent) * delta * parent * q_lokal
  const local = parentQ.clone().invert().multiply(tmpQ).multiply(parentQ);
  bone.quaternion.premultiply(local);
}

/** Kurva tendangan: ayun ke belakang, lalu sapuan ke depan, lalu kembali. Mengembalikan [paha, betis]. */
function kickCurve(t: number, power: number): [number, number] {
  const p = t / KICK_TIME;
  if (p >= 1) return [0, 0];
  const amp = 0.7 + power * 0.5;
  if (p < 0.35) {
    const k = Math.sin((p / 0.35) * (Math.PI / 2));
    return [0.55 * amp * k, 1.2 * k]; // tarik ke belakang, lutut ditekuk
  }
  if (p < 0.65) {
    const k = (p - 0.35) / 0.3;
    return [0.55 * amp - 1.65 * amp * Math.sin(k * (Math.PI / 2)), 1.2 * (1 - k)]; // sapuan ke depan
  }
  const k = (p - 0.65) / 0.35;
  return [-1.1 * amp * (1 - k), 0]; // kembali
}

interface Props {
  look: FootballerLook;
  driverRef: RefObject<FootballerDriver>;
}

export default function Footballer({ look, driverRef }: Props) {
  const gltf = useGLTF(MODEL_URL);
  const group = useRef<Group>(null);
  const rig = useMemo(() => buildRig(gltf.scene, gltf.animations, look), [gltf, look]);
  useEffect(() => () => rig.dispose(), [rig]);

  const state = useRef({
    sample: { x: 0, z: 0, facing: 0, speed: 0, sinceKick: Infinity, kickFoot: "kanan", kickPower: 0, celebrating: false } as FootballerSample,
    facing: 0,
    weights: { Idle_Loop: 1, Jog_Fwd_Loop: 0, Sprint_Loop: 0, Dance_Loop: 0 } as Record<string, number>,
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
    st.facing += diff * Math.min(1, dt * 12);
    g.rotation.y = st.facing;

    // Bobot animasi: diam / jogging / sprint / joget.
    const target: Record<string, number> = { Idle_Loop: 0, Jog_Fwd_Loop: 0, Sprint_Loop: 0, Dance_Loop: 0 };
    if (s.celebrating) target.Dance_Loop = 1;
    else if (s.speed < 0.4) target.Idle_Loop = 1;
    else if (s.speed < JOG_SPEED) {
      const k = s.speed / JOG_SPEED;
      target.Jog_Fwd_Loop = k;
      target.Idle_Loop = 1 - k;
    } else {
      const k = Math.min(1, (s.speed - JOG_SPEED) / (SPRINT_SPEED - JOG_SPEED));
      target.Sprint_Loop = k;
      target.Jog_Fwd_Loop = 1 - k;
    }
    const blend = Math.min(1, dt * 8);
    for (const name of Object.keys(target)) {
      st.weights[name] += (target[name] - st.weights[name]) * blend;
      rig.actions[name]?.setEffectiveWeight(st.weights[name]);
    }
    // Kecepatan langkah disesuaikan dengan kecepatan lari agar kaki tidak "meluncur".
    rig.actions.Jog_Fwd_Loop?.setEffectiveTimeScale(Math.max(0.6, Math.min(1.6, s.speed / JOG_SPEED)));
    rig.actions.Sprint_Loop?.setEffectiveTimeScale(Math.max(0.7, Math.min(1.4, s.speed / SPRINT_SPEED)));
    rig.mixer.update(dt * (s.timeScale ?? 1));

    // Tendangan: putar paha & betis kaki yang menendang di sekitar sumbu samping pemain.
    if (s.sinceKick < KICK_TIME && !s.celebrating) {
      const [thighAngle, calfAngle] = kickCurve(s.sinceKick, s.kickPower);
      axis.set(1, 0, 0).applyQuaternion(g.quaternion);
      const thigh = rig.thigh[s.kickFoot];
      const calf = rig.calf[s.kickFoot];
      g.updateMatrixWorld(true);
      if (thigh) rotateBoneWorld(thigh, axis, thighAngle);
      thigh?.updateMatrixWorld(true);
      if (calf) rotateBoneWorld(calf, axis, calfAngle);
    }
  });

  return (
    <group ref={group}>
      <primitive object={rig.root} />
    </group>
  );
}

useGLTF.preload(MODEL_URL);
