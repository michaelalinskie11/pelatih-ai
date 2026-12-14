"use client";

// Ribuan penonton dari 13 orang berbeda (avatar Rocketbox yang diringankan), bergerak dengan rekaman
// gerak manusia asli: menunggu, menengok, bertepuk tangan, dan bersorak.
// Pose setiap rekaman dihitung SEKALI lalu disimpan sebagai tekstur; selanjutnya GPU yang memilih
// pose tiap orang, jadi CPU tidak menggerakkan satu tulang pun selama laga.

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { type AnimationClip, AnimationMixer, type Bone, type BufferGeometry, Color, DataTexture, FloatType, type Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, NearestFilter, Object3D, RGBAFormat, type SkinnedMesh, type Texture } from "three";
import { type Cheer, type FanColors, fanSide, hash, type Seat } from "./Crowd";
import { MOTION_URL, usePeopleTextures } from "./footballer/people";

export const FANS_URL = "/models/manusia/penonton.glb";
const FPS = 15;
const COLS = 4;
/** Rekaman yang dipakai penonton: [nama, lama maksimum (detik)]. Tiga terakhir adalah sorakan. */
const CLIPS: [string, number][] = [["diam", 5], ["tengok", 4.6], ["tepuk", 7], ["sorak1", 4.2], ["sorak2", 6.7], ["sorak3", 6.3]];
const NEUTRAL = ["#e9e9ea", "#2b2d33", "#c9c1ad", "#4a6fa5", "#8e3b3b", "#3c6a4a", "#d8b04a"];

interface Baked {
  texture: DataTexture;
  size: [number, number];
  joints: number;
  rows: number;
  /** [baris awal, jumlah frame] per rekaman. */
  clips: [number, number][];
}

const bakedFor = new WeakMap<object, Baked>();
/** Pose dihitung sekali per kunjungan, dipakai bersama oleh semua tribun. */
function posesOf(key: object, people: Parameters<typeof bakePoses>[0], clips: AnimationClip[]): Baked {
  let b = bakedFor.get(key);
  if (!b) bakedFor.set(key, (b = bakePoses(people, clips)));
  return b;
}

/** Simpan matriks tulang semua orang × semua pose ke satu tekstur. */
function bakePoses(people: { root: Object3D; mesh: SkinnedMesh }[], clips: AnimationClip[]): Baked {
  const joints = people[0].mesh.skeleton.bones.length;
  const frames = CLIPS.map(([, max]) => Math.round(max * FPS));
  const rows = frames.reduce((a, b) => a + b, 0);
  const w = COLS * joints * 3;
  const h = Math.ceil(people.length / COLS) * rows;
  const data = new Float32Array(w * h * 4);
  const m = new Matrix4();
  people.forEach(({ root, mesh }, p) => {
    const mixer = new AnimationMixer(root);
    let row = Math.floor(p / COLS) * rows;
    CLIPS.forEach(([name, max], c) => {
      const clip = clips.find((x) => x.name === name)!;
      const action = mixer.clipAction(clip).play();
      const length = Math.min(max, clip.duration);
      for (let f = 0; f < frames[c]; f++, row++) {
        action.time = (f / frames[c]) * length;
        mixer.update(0);
        root.updateMatrixWorld(true);
        mesh.skeleton.bones.forEach((b, j) => {
          const e = m.multiplyMatrices(b.matrixWorld, mesh.skeleton.boneInverses[j]).elements;
          const at = (row * w + (p % COLS) * joints * 3 + j * 3) * 4;
          for (let r = 0; r < 3; r++) data.set([e[r], e[4 + r], e[8 + r], e[12 + r]], at + r * 4);
        });
      }
      action.stop();
    });
    mixer.uncacheRoot(root);
  });
  const texture = new DataTexture(data, w, h, RGBAFormat, FloatType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  let at = 0;
  return { texture, size: [w, h], joints, rows, clips: frames.map((n) => [(at += n) - n, n]) };
}

type Uniforms = { uTime: { value: number }; uCheer: { value: [number, number] } };

function fansMaterial(map: Texture, baked: Baked, brightness: number) {
  const uniforms: Uniforms = { uTime: { value: 0 }, uCheer: { value: [0, 0] } };
  const mat = new MeshLambertMaterial({ map, color: new Color(brightness, brightness, brightness) });
  const table = baked.clips.map(([a, n]) => `vec2(${a}.0, ${n}.0)`).join(", ");
  mat.customProgramCacheKey = () => "penonton-v2";
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uPose: { value: baked.texture } });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec4 skinIndex; attribute vec4 skinWeight;
        attribute vec4 iMeta; attribute vec4 iTint; attribute float iPerson;
        uniform float uTime; uniform vec2 uCheer; uniform highp sampler2D uPose;
        varying vec4 vTint;
        const vec2 CLIPS[${baked.clips.length}] = vec2[](${table});
        mat4 poseOf(float joint, ivec2 at) {
          int x = at.x + int(joint + 0.5) * 3;
          vec4 a = texelFetch(uPose, ivec2(x, at.y), 0), b = texelFetch(uPose, ivec2(x + 1, at.y), 0), c = texelFetch(uPose, ivec2(x + 2, at.y), 0);
          return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
        }`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `float heat = iMeta.x < 0.5 ? uCheer.x : (iMeta.x < 1.5 ? uCheer.y : 0.5 * max(uCheer.x, uCheer.y));
        // Tiap orang punya ambang sendiri: sorakan menyala dan padam bergelombang, tidak serempak.
        bool loud = heat > 0.08 + iMeta.z * 0.55;
        int clip = loud ? 3 + int(mod(iMeta.y * 37.0, 3.0)) : int(iMeta.w + 0.5);
        vec2 range = CLIPS[clip];
        float frame = mod(uTime * ${FPS}.0 * (0.9 + iMeta.y * 0.25) + iMeta.y * 997.0, range.y);
        ivec2 at = ivec2(int(mod(iPerson, ${COLS}.0)) * ${baked.joints * 3}, int(iPerson / ${COLS}.0) * ${baked.rows} + int(range.x + frame));
        vec2 w2 = skinWeight.xy / max(0.001, skinWeight.x + skinWeight.y);
        mat4 bone = poseOf(skinIndex.x, at) * w2.x;
        if (w2.y > 0.05) bone += poseOf(skinIndex.y, at) * w2.y;
        vec3 objectNormal = mat3(bone) * normal;
        vTint = iTint;`,
      )
      .replace("#include <begin_vertex>", "vec3 transformed = (bone * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vTint;").replace(
      "#include <map_fragment>",
      `#include <map_fragment>
      // Baju diwarnai ulang dengan warna klub; letak baju di petak tekstur sama untuk semua orang.
      vec2 cell = fract(vMapUv * 4.0);
      vec2 body = vec2(cell.x * 2.0, cell.y);
      float shirt = step(body.x, 1.0) * max(step(0.345, body.x) * step(body.x, 0.655) * step(0.08, body.y) * step(body.y, 0.84), step(0.232, body.x) * step(body.x, 0.768) * step(0.3, body.y) * step(body.y, 0.62));
      float light = dot(diffuseColor.rgb / max(diffuse, 0.001), vec3(0.299, 0.587, 0.114));
      diffuseColor.rgb = mix(diffuseColor.rgb, vTint.rgb * diffuse * (0.5 + light * 1.1), shirt * vTint.a);`,
    );
  };
  return { mat, uniforms };
}

/** Orang ke berapa yang duduk di kursi i. Penonton bergamis lebih jarang karena penampilannya paling mudah dikenali kembarannya. */
function personOf(i: number, n: number) {
  const p = Math.floor(hash(i, 21) * n);
  return p === 9 && hash(i, 22) > 0.45 ? Math.floor(hash(i, 23) * 9) : p;
}

interface Props {
  seats: Seat[];
  colors: FanColors;
  cheerRef: RefObject<Cheer>;
  /** Seberapa terang tribun dibanding lapangan. */
  brightness?: number;
  /** Semua orang memakai versi paling ringan (HP). */
  light?: boolean;
}

export default function Fans({ seats, colors, cheerRef, brightness = 0.8, light = false }: Props) {
  const gltf = useGLTF(FANS_URL);
  const motion = useGLTF(MOTION_URL);
  const [map] = usePeopleTextures(["penonton"]);
  const group = useRef<Group>(null);

  const people = useMemo(() => {
    // Pemuat glTF menomori ulang nama kembar; kembalikan agar rekaman gerak menemukan tulangnya.
    return gltf.scene.children.map((root) => {
      const meshes: Record<string, SkinnedMesh> = {};
      const restore = (o: Object3D) => {
        if ((o as Bone).isBone && typeof o.userData.name === "string") o.name = o.userData.name;
        if ((o as SkinnedMesh).isSkinnedMesh) meshes[o.name.startsWith("jauh") ? "jauh" : "dekat"] = o as SkinnedMesh;
      };
      root.traverse(restore);
      return { root, mesh: meshes.dekat, far: meshes.jauh };
    });
  }, [gltf]);
  const baked = useMemo(() => posesOf(gltf, people, motion.animations), [gltf, people, motion]);

  const built = useMemo(() => {
    const { mat, uniforms } = fansMaterial(map, baked, brightness);
    const meshes: InstancedMesh[] = [];
    const d = new Object3D();
    const c = new Color();
    people.forEach((person, p) => {
      for (const far of [false, true]) {
        const mine = seats.map((seat, i) => ({ seat, i })).filter(({ seat, i }) => personOf(i, people.length) === p && (light || seat.far === true) === far);
        if (!mine.length) continue;
        const source: BufferGeometry = (far ? person.far : person.mesh).geometry;
        const geo = source.clone();
        const meta = new Float32Array(mine.length * 4);
        const tint = new Float32Array(mine.length * 4);
        const mesh = new InstancedMesh(geo, mat, mine.length);
        mine.forEach(({ seat, i }, k) => {
          const side = fanSide(seat, i);
          const team = side === 0 ? colors.home : side === 1 ? colors.away : null;
          const r = hash(i, 1);
          c.set(team ? team[r < 0.78 ? 0 : 1] : NEUTRAL[Math.floor(r * NEUTRAL.length)]);
          // Sebagian datang dengan baju sendiri.
          tint.set([c.r, c.g, c.b, team ? (hash(i, 3) < 0.86 ? 1 : 0) : hash(i, 3) < 0.35 ? 1 : 0], k * 4);
          const idle = hash(i, 4);
          meta.set([side, hash(i, 5), hash(i, 6), idle < 0.5 ? 0 : idle < 0.72 ? 1 : idle < 0.93 || side === 2 ? 2 : 4], k * 4);
          d.position.set(seat.x, seat.y, seat.z);
          d.rotation.set(0, seat.rotY + (hash(i, 11) - 0.5) * 0.5, 0);
          d.scale.setScalar(0.94 + hash(i, 9) * 0.12);
          d.updateMatrix();
          mesh.setMatrixAt(k, d.matrix);
        });
        geo.setAttribute("iMeta", new InstancedBufferAttribute(meta, 4));
        geo.setAttribute("iTint", new InstancedBufferAttribute(tint, 4));
        geo.setAttribute("iPerson", new InstancedBufferAttribute(new Float32Array(mine.length).fill(p), 1));
        mesh.frustumCulled = false;
        meshes.push(mesh);
      }
    });
    return { mat, uniforms, meshes };
  }, [map, baked, brightness, people, seats, colors, light]);

  useEffect(() => {
    const g = group.current;
    if (!g) return;
    g.add(...built.meshes);
    return () => {
      g.remove(...built.meshes);
      for (const m of built.meshes) {
        m.geometry.dispose();
        m.dispose();
      }
      built.mat.dispose();
    };
  }, [built]);

  const uniformsRef = useRef(built.uniforms);
  useEffect(() => {
    uniformsRef.current = built.uniforms;
  }, [built]);
  useFrame(({ clock }) => {
    const u = uniformsRef.current;
    u.uTime.value = clock.elapsedTime;
    u.uCheer.value[0] = cheerRef.current.home;
    u.uCheer.value[1] = cheerRef.current.away;
  });

  return <group ref={group} />;
}

useGLTF.preload(FANS_URL);
