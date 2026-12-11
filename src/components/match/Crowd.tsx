"use client";

import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  type InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  type Points,
  SphereGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Penonton: ribuan orang low-poly (kaki, badan, lengan, kepala, rambut) dalam
// SATU InstancedMesh. Gerakannya (lompat, angkat tangan) dihitung di shader GPU,
// jadi CPU tidak perlu memperbarui ribuan posisi tiap frame.

export interface Cheer {
  /** Semangat pendukung tiap tim, 0..1 (1 = baru saja gol). */
  home: number;
  away: number;
  /** Jumlah gol tiap tim, untuk memicu konfeti & kembang api sekali per gol. */
  goals: { home: number; away: number };
}

export interface Seat {
  x: number;
  y: number;
  z: number;
  rotY: number;
  phase: number;
}

export interface FanColors {
  /** Warna utama & kedua tiap tim (jersey & celana). */
  home: [string, string];
  away: [string, string];
}

/** 0 = pendukung tuan rumah, 1 = pendukung tamu, 2 = penonton netral. */
function fanSide(seat: Seat, i: number): 0 | 1 | 2 {
  const neutral = (i * 7919) % 100 < 18 || Math.abs(seat.x) < 2.5;
  if (neutral) return 2;
  return seat.x < 0 ? 0 : 1;
}

/** Bilangan acak tetap per kursi (tidak berubah antar-render). */
function hash(i: number, salt: number) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

const SKIN = ["#f1c9a5", "#e0ac7e", "#c68b59", "#a8693f", "#8a5530", "#5f3a22"];
const HAIR = ["#1b1410", "#2b1d14", "#3a2618", "#111111", "#5a3a22", "#7a7a7a"];
const PANTS = ["#1f2a44", "#2b2b2b", "#3b4f73", "#4a3b2a", "#222831"];
const NEUTRAL = ["#f2f2f2", "#2b2b2b", "#d6d0c2", "#4a6fa5", "#b33a3a", "#3c7a4a", "#e0b23a"];

// --- Geometri satu orang ------------------------------------------------------

function tag(geo: BufferGeometry, part: number, arm: number) {
  const n = geo.getAttribute("position").count;
  geo.setAttribute("cPart", new Float32BufferAttribute(new Array(n).fill(part), 1));
  geo.setAttribute("cArm", new Float32BufferAttribute(new Array(n).fill(arm), 1));
  return geo;
}

function personGeometry() {
  const shoulderY = 1.2;
  const parts = [
    tag(new BoxGeometry(0.3, 0.68, 0.2).translate(0, 0.34, 0), 3, 0), // kaki (celana)
    tag(new CylinderGeometry(0.19, 0.16, 0.55, 8).scale(1, 1, 0.62).translate(0, 0.95, 0), 0, 0), // badan
    tag(new SphereGeometry(0.115, 10, 8).translate(0, 1.36, 0.005), 1, 0), // kepala
    tag(new SphereGeometry(0.122, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.45).translate(0, 1.372, -0.012), 2, 0), // rambut
  ];
  for (const s of [-1, 1]) {
    parts.push(tag(new BoxGeometry(0.09, 0.36, 0.09).translate(s * 0.245, shoulderY - 0.18, 0), 0, s)); // lengan baju
    parts.push(tag(new BoxGeometry(0.075, 0.12, 0.08).translate(s * 0.245, shoulderY - 0.42, 0), 1, s)); // tangan
  }
  const merged = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  parts.forEach((g) => g.dispose());
  return merged;
}

/** Pasang/ubah nilai uniform lewat fungsi (bukan assignment langsung di komponen). */
function setUniform(u: { value: number }, v: number) {
  u.value = v;
}
function setCheerUniform(u: { value: [number, number] }, c: Cheer) {
  u.value[0] = c.home;
  u.value[1] = c.away;
}

function crowdMaterial() {
  const uniforms = { uTime: { value: 0 }, uCheer: { value: [0, 0] as [number, number] } };
  const mat = new MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  mat.userData.u = uniforms;
  mat.customProgramCacheKey = () => "crowd-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uCheer = uniforms.uCheer;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float cPart; attribute float cArm;
        attribute vec3 iShirt; attribute vec3 iSkin; attribute vec3 iHair; attribute vec3 iPants; attribute vec4 iMeta;
        uniform float uTime; uniform vec2 uCheer;
        varying vec3 vFanColor;
        mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `float side = iMeta.x; float phase = iMeta.y * 6.2831; float energy = iMeta.z;
        float cheer = side < 0.5 ? uCheer.x : (side < 1.5 ? uCheer.y : 0.35 * max(uCheer.x, uCheer.y));
        cheer *= energy;
        float wave = sin(uTime * (8.0 + energy * 3.0) + phase);
        // Lengan: diam sedikit bergoyang; saat gol terangkat tinggi sambil melambai.
        float armAng = cArm * (cheer * (2.55 + 0.35 * wave) + 0.08 + 0.05 * sin(uTime * 1.3 + phase));
        vec3 objectNormal = vec3(normal);
        if (abs(cArm) > 0.5) objectNormal.xy = rot2(armAng) * objectNormal.xy;
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = vec3(position);
        if (abs(cArm) > 0.5) {
          vec2 pivot = vec2(cArm * 0.245, 1.2);
          transformed.xy = pivot + rot2(armAng) * (transformed.xy - pivot);
        }
        transformed.y += cheer * max(0.0, sin(uTime * 7.0 + phase)) * 0.5;
        transformed.x += 0.02 * sin(uTime * 1.1 + phase * 2.0);
        vFanColor = cPart < 0.5 ? iShirt : (cPart < 1.5 ? iSkin : (cPart < 2.5 ? iHair : iPants));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFanColor;")
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse * vFanColor, opacity );");
  };
  return mat;
}

// --- Bendera yang dikibarkan penonton ----------------------------------------

function flagGeometry() {
  const pole = new CylinderGeometry(0.02, 0.02, 2.4, 4).translate(0, 1.2, 0);
  const cloth = new PlaneGeometry(1.0, 0.62, 12, 1).translate(0.5, 2.05, 0);
  const mark = (g: BufferGeometry, v: number) => {
    const n = g.getAttribute("position").count;
    g.setAttribute("fCloth", new Float32BufferAttribute(new Array(n).fill(v), 1));
    return g.toNonIndexed();
  };
  const merged = mergeGeometries([mark(pole, 0), mark(cloth, 1)]);
  pole.dispose();
  cloth.dispose();
  return merged;
}

function flagMaterial() {
  const uniforms = { uTime: { value: 0 }, uCheer: { value: [0, 0] as [number, number] } };
  const mat = new MeshStandardMaterial({ roughness: 0.9, side: DoubleSide });
  mat.userData.u = uniforms;
  mat.customProgramCacheKey = () => "crowd-flag-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uCheer = uniforms.uCheer;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float fCloth; attribute vec2 iFlag;
        uniform float uTime; uniform vec2 uCheer;
        mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = vec3(position);
        float phase = iFlag.y * 6.2831;
        float cheer = iFlag.x < 0.5 ? uCheer.x : uCheer.y;
        // Kain berkibar: gelombang yang makin besar ke ujung bendera.
        float along = clamp(transformed.x, 0.0, 1.0);
        transformed.z += fCloth * sin(transformed.x * 6.0 - uTime * (5.0 + cheer * 6.0) + phase) * along * (0.1 + cheer * 0.12);
        // Seluruh tiang diayun ke kiri-kanan saat timnya mencetak gol.
        float sway = (0.12 + cheer * 0.55) * sin(uTime * (1.6 + cheer * 3.0) + phase);
        transformed.xy = rot2(sway) * transformed.xy;
        transformed.y += cheer * max(0.0, sin(uTime * 7.0 + phase)) * 0.5;`,
      )
      .replace("#include <color_vertex>", "#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nif (fCloth < 0.5) vColor.rgb = vec3(0.22);\n#endif");
  };
  return mat;
}

// --- Komponen ------------------------------------------------------------------

interface CrowdProps {
  seats: Seat[];
  colors: FanColors;
  cheerRef: RefObject<Cheer>;
}

export function Crowd({ seats, colors, cheerRef }: CrowdProps) {
  const mesh = useRef<InstancedMesh>(null);
  const flags = useRef<InstancedMesh>(null);

  const material = useMemo(() => crowdMaterial(), []);
  const fMaterial = useMemo(() => flagMaterial(), []);

  // Geometri + atribut per orang (warna baju, kulit, rambut, celana, sisi dukungan).
  const geometry = useMemo(() => {
    const geo = personGeometry();
    const n = seats.length;
    const shirt = new Float32Array(n * 3);
    const skin = new Float32Array(n * 3);
    const hair = new Float32Array(n * 3);
    const pants = new Float32Array(n * 3);
    const meta = new Float32Array(n * 4);
    const c = new Color();
    seats.forEach((seat, i) => {
      const side = fanSide(seat, i);
      const r = hash(i, 1);
      const team = side === 0 ? colors.home : side === 1 ? colors.away : null;
      // Pendukung: kebanyakan pakai jersey tim, sebagian warna kedua tim.
      const shirtHex = team ? team[r < 0.72 ? 0 : 1] : NEUTRAL[Math.floor(r * NEUTRAL.length)];
      c.set(shirtHex).toArray(shirt, i * 3);
      c.set(SKIN[Math.floor(hash(i, 2) * SKIN.length)]).toArray(skin, i * 3);
      c.set(HAIR[Math.floor(hash(i, 3) * HAIR.length)]).toArray(hair, i * 3);
      c.set(PANTS[Math.floor(hash(i, 4) * PANTS.length)]).toArray(pants, i * 3);
      meta.set([side, hash(i, 5), side === 2 ? 0.5 : 0.75 + hash(i, 6) * 0.25, 0], i * 4);
    });
    geo.setAttribute("iShirt", new InstancedBufferAttribute(shirt, 3));
    geo.setAttribute("iSkin", new InstancedBufferAttribute(skin, 3));
    geo.setAttribute("iHair", new InstancedBufferAttribute(hair, 3));
    geo.setAttribute("iPants", new InstancedBufferAttribute(pants, 3));
    geo.setAttribute("iMeta", new InstancedBufferAttribute(meta, 4));
    return geo;
  }, [seats, colors]);

  // Sekitar 1 dari 9 pendukung membawa bendera.
  const flagSeats = useMemo(
    () => seats.map((s, i) => ({ s, i, side: fanSide(s, i) })).filter(({ i, side }) => side !== 2 && hash(i, 7) < 0.11),
    [seats],
  );
  const fGeometry = useMemo(() => {
    const geo = flagGeometry();
    const data = new Float32Array(flagSeats.length * 2);
    flagSeats.forEach(({ i, side }, k) => data.set([side, hash(i, 8)], k * 2));
    geo.setAttribute("iFlag", new InstancedBufferAttribute(data, 2));
    return geo;
  }, [flagSeats]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => fGeometry.dispose(), [fGeometry]);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => () => fMaterial.dispose(), [fMaterial]);

  // Posisi tiap orang cukup diatur sekali.
  useEffect(() => {
    const m = mesh.current;
    const f = flags.current;
    if (!m || !f) return;
    const d = new Object3D();
    seats.forEach((seat, i) => {
      const h = 0.92 + hash(i, 9) * 0.16;
      const w = 0.9 + hash(i, 10) * 0.22;
      d.position.set(seat.x, seat.y, seat.z);
      d.rotation.set(0, seat.rotY + (hash(i, 11) - 0.5) * 0.3, 0);
      d.scale.set(w, h, w);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();

    const c = new Color();
    flagSeats.forEach(({ s, i, side }, k) => {
      d.position.set(s.x + 0.25, s.y, s.z);
      d.rotation.set(0, s.rotY + Math.PI / 2 + (hash(i, 12) - 0.5) * 0.6, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      f.setMatrixAt(k, d.matrix);
      const team = side === 0 ? colors.home : colors.away;
      c.set(team[hash(i, 13) < 0.6 ? 0 : 1]);
      f.setColorAt(k, c);
    });
    f.instanceMatrix.needsUpdate = true;
    if (f.instanceColor) f.instanceColor.needsUpdate = true;
    f.computeBoundingSphere();
  }, [seats, flagSeats, colors]);

  useFrame(({ clock }) => {
    for (const ref of [mesh, flags]) {
      const mat = ref.current?.material as MeshStandardMaterial | undefined;
      if (!mat) continue;
      setUniform(mat.userData.u.uTime, clock.elapsedTime);
      setCheerUniform(mat.userData.u.uCheer, cheerRef.current);
    }
  });

  return (
    <group>
      <instancedMesh ref={mesh} args={[geometry, material, seats.length]} frustumCulled={false} />
      <instancedMesh key={flagSeats.length} ref={flags} args={[fGeometry, fMaterial, flagSeats.length]} frustumCulled={false} />
    </group>
  );
}

// --- Pesta gol: konfeti dari tribun + kembang api di langit ---------------------

const CONFETTI = 700;
const SPARKS = 420;

interface Particles {
  pos: Float32Array;
  vel: Float32Array;
  life: Float32Array;
  spin: Float32Array;
}

const makeParticles = (n: number): Particles => ({
  pos: new Float32Array(n * 3),
  vel: new Float32Array(n * 3),
  life: new Float32Array(n),
  spin: new Float32Array(n),
});

interface CelebrationProps {
  seats: Seat[];
  colors: FanColors;
  cheerRef: RefObject<Cheer>;
  /** Kembang api hanya di stadion terbuka. */
  fireworks: boolean;
}

export function Celebration({ seats, colors, cheerRef, fireworks }: CelebrationProps) {
  const confetti = useRef<InstancedMesh>(null);
  const sparks = useRef<Points>(null);
  const state = useRef<{ conf: Particles; spark: Particles; prev: { home: number; away: number }; bursts: { t: number; side: 0 | 1 }[]; time: number } | null>(null);

  const sparkBuffers = useMemo(() => ({ pos: new Float32Array(SPARKS * 3).fill(-100), col: new Float32Array(SPARKS * 3) }), []);

  const sideSeats = useMemo(() => [seats.filter((s) => s.x < -3), seats.filter((s) => s.x > 3)] as const, [seats]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (!state.current) {
      state.current = { conf: makeParticles(CONFETTI), spark: makeParticles(SPARKS), prev: { home: 0, away: 0 }, bursts: [], time: 0 };
    }
    const st = state.current;
    st.time += dt;
    const cheer = cheerRef.current;
    const cm = confetti.current;
    const sp = sparks.current;
    if (!cm || !sp) return;

    // Gol baru: pesta di tribun tim yang mencetak gol.
    (["home", "away"] as const).forEach((key, side) => {
      if (cheer.goals[key] > st.prev[key]) launch(side as 0 | 1);
      st.prev[key] = cheer.goals[key];
    });

    function launch(side: 0 | 1) {
      const pool = sideSeats[side];
      if (!pool.length) return;
      const palette = [...(side === 0 ? colors.home : colors.away), "#ffffff", "#ffd21f"];
      const col = new Color();
      for (let i = 0; i < CONFETTI; i++) {
        const seat = pool[Math.floor(Math.random() * pool.length)];
        st.conf.pos.set([seat.x, seat.y + 1.8, seat.z], i * 3);
        st.conf.vel.set([(Math.random() - 0.5) * 3, 4 + Math.random() * 5, (Math.random() - 0.5) * 3], i * 3);
        st.conf.life[i] = 4 + Math.random() * 3;
        st.conf.spin[i] = Math.random() * 10;
        col.set(palette[i % palette.length]);
        cm!.setColorAt(i, col);
      }
      if (cm!.instanceColor) cm!.instanceColor.needsUpdate = true;
      if (fireworks) for (let k = 0; k < 6; k++) st.bursts.push({ t: st.time + k * 0.45 + Math.random() * 0.2, side });
    }

    // Konfeti: naik, lalu melayang turun sambil berputar.
    const d = new Object3D();
    let alive = 0;
    for (let i = 0; i < CONFETTI; i++) {
      const life = st.conf.life[i];
      if (life <= 0) {
        d.position.set(0, -50, 0);
        d.scale.setScalar(0);
      } else {
        alive++;
        st.conf.life[i] = life - dt;
        const v = st.conf.vel;
        v[i * 3 + 1] = Math.max(v[i * 3 + 1] - 9 * dt, -1.6); // jatuh pelan karena hambatan udara
        v[i * 3] *= 1 - dt * 0.6;
        v[i * 3 + 2] *= 1 - dt * 0.6;
        const p = st.conf.pos;
        p[i * 3] += (v[i * 3] + Math.sin(st.time * 3 + i) * 0.6) * dt;
        p[i * 3 + 1] += v[i * 3 + 1] * dt;
        p[i * 3 + 2] += v[i * 3 + 2] * dt;
        const s = st.conf.spin[i] + st.time * 6;
        d.position.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
        d.rotation.set(s, s * 0.7, s * 0.3);
        d.scale.setScalar(Math.min(1, life));
      }
      d.updateMatrix();
      cm.setMatrixAt(i, d.matrix);
    }
    cm.instanceMatrix.needsUpdate = true;
    cm.visible = alive > 0;

    // Kembang api: ledakan bola partikel di atas tribun tim yang mencetak gol.
    const sk = st.spark;
    const due = st.bursts.filter((b) => b.t <= st.time);
    st.bursts = st.bursts.filter((b) => b.t > st.time);
    const posAttr = sp.geometry.getAttribute("position");
    const colAttr = sp.geometry.getAttribute("color");
    const col = new Color();
    for (const b of due) {
      // Meledak tepat di atas tribun seberang, di sisi pendukung tim yang mencetak gol.
      const cx = (b.side === 0 ? -1 : 1) * (5 + Math.random() * 13);
      const cy = 10 + Math.random() * 4;
      const cz = -14 - Math.random() * 6;
      const palette = [...(b.side === 0 ? colors.home : colors.away), "#ffffff", "#ffd21f"];
      col.set(palette[Math.floor(Math.random() * palette.length)]);
      let made = 0;
      for (let i = 0; i < SPARKS && made < 70; i++) {
        if (sk.life[i] > 0) continue;
        const u = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        const speed = 6 + Math.random() * 2;
        sk.pos.set([cx, cy, cz], i * 3);
        sk.vel.set([r * Math.cos(a) * speed, u * speed, r * Math.sin(a) * speed], i * 3);
        sk.life[i] = 1.4 + Math.random() * 0.5;
        colAttr.setXYZ(i, col.r * 2, col.g * 2, col.b * 2);
        made++;
      }
    }
    let sparksAlive = 0;
    for (let i = 0; i < SPARKS; i++) {
      if (sk.life[i] <= 0) {
        posAttr.setXYZ(i, 0, -100, 0);
        continue;
      }
      sparksAlive++;
      sk.life[i] -= dt;
      sk.vel[i * 3 + 1] -= 4 * dt;
      for (let k = 0; k < 3; k++) {
        sk.vel[i * 3 + k] *= 1 - dt * 1.2;
        sk.pos[i * 3 + k] += sk.vel[i * 3 + k] * dt;
      }
      // Meredup menjelang padam.
      const fade = Math.min(1, sk.life[i] / 0.6);
      posAttr.setXYZ(i, sk.pos[i * 3], sk.pos[i * 3 + 1], sk.pos[i * 3 + 2]);
      if (fade < 1) colAttr.setXYZ(i, colAttr.getX(i) * 0.96, colAttr.getY(i) * 0.96, colAttr.getZ(i) * 0.96);
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sp.visible = sparksAlive > 0;
  });

  return (
    <group>
      <instancedMesh ref={confetti} args={[undefined, undefined, CONFETTI]} frustumCulled={false} visible={false}>
        <planeGeometry args={[0.34, 0.22]} />
        <meshStandardMaterial side={DoubleSide} roughness={0.6} />
      </instancedMesh>
      <points ref={sparks} frustumCulled={false} visible={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[sparkBuffers.pos, 3]} />
          <bufferAttribute attach="attributes-color" args={[sparkBuffers.col, 3]} />
        </bufferGeometry>
        <pointsMaterial size={0.45} vertexColors transparent depthWrite={false} blending={AdditiveBlending} sizeAttenuation fog={false} />
      </points>
    </group>
  );
}
