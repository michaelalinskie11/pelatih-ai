"use client";

import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  type BufferGeometry,
  CanvasTexture,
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
  SRGBColorSpace,
} from "three";
import { crestUrl } from "@/game/crests";
import { teamById } from "@/game/teams";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Suasana tribun: bendera, konfeti, dan kembang api. Orang-orangnya ada di Fans.tsx.

export interface Cheer {
  /** Semangat pendukung tiap tim, 0..1 (1 = baru saja gol). */
  home: number;
  away: number;
  /** Jumlah gol tiap tim, untuk memicu konfeti & kembang api sekali per gol. */
  goals: { home: number; away: number };
  /** Naik satu setiap kali kembang api pertunjukan dinyalakan (upacara masuk lapangan). */
  show?: number;
}

export interface Seat {
  x: number;
  y: number;
  z: number;
  rotY: number;
  /** Tribun atas: memakai model yang lebih ringan. */
  far?: boolean;
}

export interface FanColors {
  /** Warna utama & kedua tiap tim (jersey & celana). */
  home: [string, string];
  away: [string, string];
}

/** 0 = pendukung tuan rumah, 1 = pendukung tamu, 2 = penonton netral. */
export function fanSide(seat: Seat, i: number): 0 | 1 | 2 {
  const neutral = (i * 7919) % 100 < 18 || Math.abs(seat.x) < 2.5;
  if (neutral) return 2;
  return seat.x < 0 ? 0 : 1;
}

/** Bilangan acak tetap per kursi (tidak berubah antar-render). */
export function hash(i: number, salt: number) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Pasang/ubah nilai uniform lewat fungsi (bukan assignment langsung di komponen). */
function setUniform(u: { value: number }, v: number) {
  u.value = v;
}
function setCheerUniform(u: { value: [number, number] }, c: Cheer) {
  u.value[0] = c.home;
  u.value[1] = c.away;
}

// --- Bendera yang dikibarkan penonton ----------------------------------------

function flagGeometry() {
  const pole = new CylinderGeometry(0.018, 0.018, 2.7, 5).translate(0, 1.35, 0);
  const cloth = new PlaneGeometry(1.35, 0.9, 14, 2).translate(0.675, 2.22, 0);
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

/** Desain bendera per klub: lambang besar, belang warna klub dengan lambang, dan nama klub. */
const FLAG_DESIGNS = 3;

/** Satu tekstur untuk semua bendera: baris = tim, kolom = desain. Lambang menyusul begitu termuat. */
function flagTexture(colors: FanColors, teams: [string?, string?]) {
  const [w, h] = [384, 256];
  const c = document.createElement("canvas");
  c.width = w * FLAG_DESIGNS;
  c.height = h * 2;
  const g = c.getContext("2d")!;
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  ([0, 1] as const).forEach((side) => {
    const [main, second] = side === 0 ? colors.home : colors.away;
    const id = teams[side];
    const light = (hex: string) => [1, 3, 5].reduce((s, i, k) => s + parseInt(hex.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][k], 0) > 150;
    const draw = (crest?: HTMLImageElement) => {
      for (let d = 0; d < FLAG_DESIGNS; d++) {
        g.save();
        g.translate(d * w, side * h);
        g.beginPath();
        g.rect(0, 0, w, h);
        g.clip();
        g.fillStyle = main;
        g.fillRect(0, 0, w, h);
        g.fillStyle = second;
        if (d === 0) {
          g.fillRect(0, 0, w, 26);
          g.fillRect(0, h - 26, w, 26);
          if (crest) g.drawImage(crest, w / 2 - 80, 38, 160, 180);
        } else if (d === 1) {
          for (let k = 0; k < 3; k++) g.fillRect(64 + k * 128, 0, 64, h);
          if (crest) g.drawImage(crest, w / 2 - 68, 52, 136, 152);
        } else {
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(120, h / 2);
          g.lineTo(0, h);
          g.fill();
          g.fillStyle = light(main) ? "#10131b" : "#ffffff";
          g.font = "800 84px 'Barlow Condensed', 'Arial Narrow', sans-serif";
          g.textAlign = "center";
          const words = (id ? teamById(id).name : "").toUpperCase().split(" ");
          const lines = [words.slice(0, -1).join(" "), words.at(-1) ?? ""];
          lines.forEach((t, k) => g.fillText(t, w / 2 + 44, 116 + k * 88, w - 130));
        }
        g.restore();
      }
      tex.needsUpdate = true;
    };
    draw();
    if (!id) return;
    const img = new Image();
    img.onload = () => draw(img);
    img.src = crestUrl(id);
    document.fonts?.ready.then(() => draw(img.complete && img.naturalWidth ? img : undefined));
  });
  return tex;
}

function flagMaterial(map: CanvasTexture) {
  const uniforms = { uTime: { value: 0 }, uCheer: { value: [0, 0] as [number, number] } };
  const mat = new MeshStandardMaterial({ map, roughness: 0.9, side: DoubleSide });
  mat.userData.u = uniforms;
  mat.customProgramCacheKey = () => "bendera-v2";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uCheer = uniforms.uCheer;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float fCloth; attribute vec3 iFlag;
        uniform float uTime; uniform vec2 uCheer;
        varying float vCloth;
        mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }`,
      )
      .replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv = vec2((uv.x + iFlag.z) / ${FLAG_DESIGNS}.0, (uv.y + (iFlag.x < 0.5 ? 1.0 : 0.0)) * 0.5);\nvCloth = fCloth;`)
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = vec3(position);
        float phase = iFlag.y * 6.2831;
        float cheer = iFlag.x < 0.5 ? uCheer.x : uCheer.y;
        // Kain berkibar: gelombang yang makin besar ke ujung bendera.
        float along = clamp(transformed.x / 1.35, 0.0, 1.0);
        transformed.z += fCloth * sin(transformed.x * 5.0 - uTime * (5.0 + cheer * 6.0) + phase + transformed.y) * along * (0.13 + cheer * 0.12);
        transformed.y -= fCloth * along * along * 0.1;
        // Seluruh tiang diayun ke kiri-kanan saat timnya mencetak gol.
        float sway = (0.14 + cheer * 0.55) * sin(uTime * (1.6 + cheer * 3.0) + phase);
        transformed.xy = rot2(sway) * transformed.xy;
        transformed.y += cheer * max(0.0, sin(uTime * 7.0 + phase)) * 0.5;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vCloth;")
      .replace("#include <map_fragment>", "#include <map_fragment>\nif (vCloth < 0.5) diffuseColor.rgb = vec3(0.2);");
  };
  return mat;
}

// --- Komponen ------------------------------------------------------------------

interface FlagsProps {
  seats: Seat[];
  colors: FanColors;
  teams: [string?, string?];
  cheerRef: RefObject<Cheer>;
}

/** Bendera besar klub yang sedang bertanding, dikibarkan pendukungnya masing-masing. */
export function Flags({ seats, colors, teams, cheerRef }: FlagsProps) {
  const flags = useRef<InstancedMesh>(null);
  const map = useMemo(() => flagTexture(colors, teams), [colors, teams]);
  const material = useMemo(() => flagMaterial(map), [map]);
  const flagSeats = useMemo(() => seats.map((s, i) => ({ s, i, side: fanSide(s, i) })).filter(({ s, i, side }) => side !== 2 && s.z < 8 && hash(i, 7) < 0.05), [seats]);
  const geometry = useMemo(() => {
    const geo = flagGeometry();
    const data = new Float32Array(flagSeats.length * 3);
    flagSeats.forEach(({ i, side }, k) => data.set([side, hash(i, 8), Math.floor(hash(i, 13) * FLAG_DESIGNS)], k * 3));
    geo.setAttribute("iFlag", new InstancedBufferAttribute(data, 3));
    return geo;
  }, [flagSeats]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(
    () => () => {
      material.dispose();
      map.dispose();
    },
    [material, map],
  );

  useEffect(() => {
    const f = flags.current;
    if (!f) return;
    const d = new Object3D();
    flagSeats.forEach(({ s, i }, k) => {
      d.position.set(s.x, s.y + 0.5, s.z);
      d.rotation.set(0, s.rotY + (hash(i, 12) - 0.5) * 0.7, 0);
      d.scale.setScalar(0.95 + hash(i, 14) * 0.6);
      d.updateMatrix();
      f.setMatrixAt(k, d.matrix);
    });
    f.instanceMatrix.needsUpdate = true;
  }, [flagSeats, material]);

  useFrame(({ clock }) => {
    const mat = flags.current?.material as MeshStandardMaterial | undefined;
    if (!mat) return;
    setUniform(mat.userData.u.uTime, clock.elapsedTime);
    setCheerUniform(mat.userData.u.uCheer, cheerRef.current);
  });

  return <instancedMesh key={flagSeats.length} ref={flags} args={[geometry, material, flagSeats.length]} frustumCulled={false} />;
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
  const state = useRef<{ conf: Particles; spark: Particles; prev: { home: number; away: number }; show: number; bursts: { t: number; side: 0 | 1 }[]; time: number } | null>(null);

  const sparkBuffers = useMemo(() => ({ pos: new Float32Array(SPARKS * 3).fill(-100), col: new Float32Array(SPARKS * 3) }), []);

  const sideSeats = useMemo(() => [seats.filter((s) => s.x < -3), seats.filter((s) => s.x > 3)] as const, [seats]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (!state.current) {
      state.current = { conf: makeParticles(CONFETTI), spark: makeParticles(SPARKS), prev: { home: 0, away: 0 }, show: 0, bursts: [], time: 0 };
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
    if ((cheer.show ?? 0) > st.show) {
      st.show = cheer.show ?? 0;
      if (fireworks) for (let k = 0; k < 10; k++) st.bursts.push({ t: st.time + k * 0.32 + Math.random() * 0.15, side: (k % 2) as 0 | 1 });
    }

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
