"use client";

// Lapangan. Garis, belang potongan rumput, dan efek lantai LED dihitung di shader, jadi tetap
// tajam dari dekat (tayangan ulang) maupun dari jauh (kamera TV).
// Koordinat: simulasi (x, y) = dunia 3D (x, z). Lapangan di bidang y = 0.

import { useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { CanvasTexture, Color, DoubleSide, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, type Texture, Vector2 } from "three";
import type { StadiumPreset } from "@/game/setup";
import { BOX_DEPTH, BOX_HALF_WIDTH, GOAL_HALF, HALF_LENGTH, HALF_WIDTH } from "@/sim/constants";
import type { Cheer } from "./Crowd";
import type { SimView } from "./simView";

const f = (n: number) => n.toFixed(3);

/** Jarak ke garis lapangan terdekat (meter), dipakai rumput dan lantai LED. */
export const LINES_GLSL = /* glsl */ `
float boxEdge(vec2 p, vec2 b) { vec2 d = abs(p) - b; return abs(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0)); }
float pitchLines(vec2 p) {
  const vec2 H = vec2(${f(HALF_LENGTH)}, ${f(HALF_WIDTH)});
  float d = boxEdge(p, H);
  float inside = step(abs(p.x), H.x) * step(abs(p.y), H.y);
  float m = min(abs(p.x), abs(length(p) - 3.0));
  m = min(m, max(0.0, length(p) - 0.1));
  vec2 q = vec2(H.x - abs(p.x), p.y);
  m = min(m, boxEdge(q, vec2(${f(BOX_DEPTH)}, ${f(BOX_HALF_WIDTH)})));
  m = min(m, max(0.0, length(q - vec2(6.0, 0.0)) - 0.08));
  m = min(m, abs(length(vec2(q.x, H.y - abs(p.y))) - 0.6));
  return min(d, mix(99.0, m, inside));
}
float lineMask(vec2 p) {
  float d = pitchLines(p);
  float w = max(fwidth(d), 0.002);
  return 1.0 - smoothstep(0.05 - w * 0.5, 0.05 + w, d);
}
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2(vec2 p) {
  vec2 i = floor(p), u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}`;

const WORLD_VERTEX = (s: string) =>
  s.replace("#include <common>", "#include <common>\nvarying vec3 vGround;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz;");

const AREA: [number, number] = [HALF_LENGTH * 2 + 5.7, HALF_WIDTH * 2 + 5.7];

function grassMaterial(map: Texture, normalMap: Texture, colors: [string, string]) {
  const mat = new MeshStandardMaterial({ map, normalMap, normalScale: new Vector2(1.3, 1.3), roughness: 0.88 });
  const [a, b] = colors.map((c) => new Color(c));
  mat.customProgramCacheKey = () => "rumput-v2";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassA = { value: a };
    shader.uniforms.uGrassB = { value: b };
    shader.vertexShader = WORLD_VERTEX(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vGround; uniform vec3 uGrassA; uniform vec3 uGrassB;\n${LINES_GLSL}`)
      .replace(
        "#include <map_fragment>",
        `vec2 p = vGround.xz;
        // Dua skala tekstur digabung agar pengulangannya tidak terlihat dari jauh.
        float blade = dot(texture2D(map, vMapUv).rgb, vec3(0.333)) / 0.2;
        float patchy = dot(texture2D(map, vMapUv.yx * 0.173 + 0.31).rgb, vec3(0.333)) / 0.2;
        // Belang potongan rumput: helai yang rebah menjauhi kamera memantulkan lebih banyak cahaya.
        vec2 toEye = normalize(cameraPosition.xz - p);
        float inPitch = step(abs(p.x), ${f(HALF_LENGTH)}) * step(abs(p.y), ${f(HALF_WIDTH)});
        float band = sin(p.x * 3.14159265 / 4.0);
        float lay = smoothstep(-0.12, 0.12, band) * 2.0 - 1.0;
        float cross2 = smoothstep(-0.12, 0.12, sin(p.y * 3.14159265 / 4.0)) * 2.0 - 1.0;
        float sheen = (lay * toEye.y * 0.8 + cross2 * toEye.x * 0.5) * mix(0.35, 1.0, inPitch);
        vec3 turf = mix(uGrassA, uGrassB, 0.5 + 0.36 * sheen);
        turf *= mix(0.3, 1.0, pow(blade, 1.7)) * mix(0.84, 1.0, patchy) * (0.86 + 0.28 * noise2(p * 0.33)) * mix(0.62, 1.0, inPitch);
        // Rumput menipis di depan gawang dan titik tengah.
        float worn = smoothstep(3.2, 0.4, length(vec2(${f(HALF_LENGTH)} - abs(p.x) - 1.2, p.y * 0.8))) * 0.5 + smoothstep(1.4, 0.1, length(p)) * 0.3;
        turf = mix(turf, turf * vec3(1.2, 1.02, 0.72), worn * noise2(p * 2.7));
        // Cat garis menempel pada helai: sedikit berbintik.
        float paint = lineMask(p) * (0.8 + 0.2 * step(0.35, blade * 0.6));
        diffuseColor.rgb = mix(turf, vec3(0.82, 0.85, 0.82) * mix(0.8, 1.05, blade * 0.7), paint);`,
      );
  };
  return mat;
}

interface CourtUniforms {
  uTime: { value: number };
  uBall: { value: Vector2 };
  uGoal: { value: number };
  uTeam: { value: Color };
}

/** Lantai kaca LED (seperti ASB GlassFloor): garis menyala, kisi heksagon, dan riak di bawah bola. */
export function courtMaterial(neon: [string, string]) {
  const uniforms: CourtUniforms = { uTime: { value: 0 }, uBall: { value: new Vector2() }, uGoal: { value: 0 }, uTeam: { value: new Color("#ffffff") } };
  const mat = new MeshStandardMaterial({ color: "#070b14", roughness: 0.16, metalness: 0.55, envMapIntensity: 1.5, emissive: "#ffffff" });
  mat.customProgramCacheKey = () => "lantai-led-v1";
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uNeonA: { value: new Color(neon[0]) }, uNeonB: { value: new Color(neon[1]) } });
    shader.vertexShader = WORLD_VERTEX(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vGround; uniform float uTime; uniform vec2 uBall; uniform float uGoal; uniform vec3 uTeam; uniform vec3 uNeonA; uniform vec3 uNeonB;\n${LINES_GLSL}
        vec3 hexCell(vec2 p) {
          const vec2 s = vec2(1.0, 1.7320508);
          vec4 hc = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
          vec4 h = vec4(p - hc.xy * s, p - (hc.zw + 0.5) * s);
          vec2 q = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw;
          vec2 id = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? hc.xy : hc.zw + 9.4;
          q = abs(q);
          return vec3(0.5 - max(dot(q, s * 0.5), q.x), id);
        }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `vec2 p = vGround.xz;
        float inPitch = step(abs(p.x), ${f(HALF_LENGTH)}) * step(abs(p.y), ${f(HALF_WIDTH)});
        vec3 cell = hexCell(p * 1.05);
        float seam = 1.0 - smoothstep(0.0, 0.03 + fwidth(cell.x), cell.x);
        float spark = hash21(cell.yz);
        float toBall = length(p - uBall);
        // Panel menyala di sekitar bola, dan riak yang merambat keluar.
        float glow = exp(-toBall * 0.62) * 0.55;
        float ripple = exp(-abs(fract(toBall * 0.16 - uTime * 0.55) - 0.5) * 14.0) * exp(-toBall * 0.22) * 0.35;
        float idle = pow(0.5 + 0.5 * sin(uTime * 0.7 + spark * 6.2831), 10.0) * 0.05;
        vec3 side = mix(uNeonA, uNeonB, smoothstep(-9.0, 9.0, p.x));
        vec3 led = side * (seam * 0.05 + idle + (glow + ripple) * (0.25 + 0.75 * spark)) * mix(0.35, 1.0, inPitch);
        // Gol: seluruh lantai berdenyut dengan warna tim.
        float wave = 0.5 + 0.5 * sin(length(p) * 0.9 - uTime * 9.0);
        led += uTeam * uGoal * (wave * 0.5 + seam * 0.5) * (0.35 + 0.65 * spark);
        totalEmissiveRadiance = led + mix(side, vec3(1.0), 0.72) * lineMask(p) * 1.5;`,
      );
  };
  return { mat, uniforms };
}

function netTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.strokeStyle = "#ffffff";
  g.lineWidth = 5;
  g.strokeRect(0, 0, 64, 64);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const POST = 0.06;
const GOAL_H = 2.05;

function Goal({ side, net, glow }: { side: 1 | -1; net: Texture; glow?: string }) {
  const top = 0.75;
  const deep = 1.5;
  // Jaring: atap pendek, punggung miring, dan dua sisi.
  const back = Math.hypot(deep - top, GOAL_H);
  const panels = useMemo(() => {
    const sized = (w: number, h: number) => {
      const g = new PlaneGeometry(w, h);
      const uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 8, uv.getY(i) * h * 8);
      return g;
    };
    const sidePanel = sized(deep, GOAL_H);
    const pos = sidePanel.getAttribute("position");
    // Sudut atas belakang ditarik maju mengikuti kemiringan jaring.
    for (let i = 0; i < pos.count; i++) if (pos.getX(i) > 0 && pos.getY(i) > 0) pos.setX(i, pos.getX(i) - (deep - top));
    return { roof: sized(top, GOAL_HALF * 2), back: sized(back, GOAL_HALF * 2), side: sidePanel };
  }, [back]);
  useEffect(() => () => Object.values(panels).forEach((g) => g.dispose()), [panels]);
  const post = <meshStandardMaterial color="#f6f7f9" roughness={0.28} metalness={0.25} {...(glow ? { emissive: glow, emissiveIntensity: 1.4 } : {})} />;
  const netMat = <meshStandardMaterial map={net} alphaMap={net} transparent alphaTest={0.02} opacity={0.75} side={DoubleSide} roughness={0.9} depthWrite={false} />;
  return (
    <group position={[side * HALF_LENGTH, 0, 0]} rotation={[0, side === 1 ? 0 : Math.PI, 0]}>
      {[-GOAL_HALF, GOAL_HALF].map((z) => (
        <group key={z}>
          <mesh position={[0, GOAL_H / 2, z]} castShadow>
            <cylinderGeometry args={[POST, POST, GOAL_H, 16]} />
            {post}
          </mesh>
          <mesh position={[deep / 2, GOAL_H / 2, z]} geometry={panels.side}>
            {netMat}
          </mesh>
          <mesh position={[(top + deep) / 2, GOAL_H / 2, z]} rotation={[0, 0, Math.atan2(deep - top, GOAL_H)]}>
            <cylinderGeometry args={[0.025, 0.025, back, 8]} />
            {post}
          </mesh>
        </group>
      ))}
      <mesh position={[0, GOAL_H, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[POST, POST, GOAL_HALF * 2 + POST * 2, 16]} />
        {post}
      </mesh>
      <mesh position={[top / 2, GOAL_H, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={panels.roof}>
        {netMat}
      </mesh>
      <mesh position={[(top + deep) / 2, GOAL_H / 2, 0]} rotation={[-Math.PI / 2, Math.atan2(GOAL_H, deep - top), 0]} geometry={panels.back}>
        {netMat}
      </mesh>
      <mesh position={[deep, 0.03, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.03, 0.03, GOAL_HALF * 2, 8]} />
        {post}
      </mesh>
    </group>
  );
}

interface Props {
  preset: StadiumPreset;
  viewRef: RefObject<SimView>;
  cheerRef: RefObject<Cheer>;
  teamColors: [string, string];
}

export default function Pitch({ preset, viewRef, cheerRef, teamColors }: Props) {
  const [map, normalMap] = useTexture(["/textures/rumput.webp", "/textures/rumput-normal.webp"], (loaded) => {
    (loaded as Texture[]).forEach((t, i) => {
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = 12;
      if (!i) t.colorSpace = SRGBColorSpace;
      t.needsUpdate = true;
    });
  });
  const glass = preset.floor === "kaca";
  const ground = useMemo(() => {
    const g = new PlaneGeometry(...AREA).rotateX(-Math.PI / 2);
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * AREA[0]) / 1.25, (uv.getY(i) * AREA[1]) / 1.25);
    return g;
  }, []);
  const floor = useMemo(() => (glass ? courtMaterial(preset.neon) : { mat: grassMaterial(map, normalMap, preset.grass), uniforms: null }), [glass, map, normalMap, preset]);
  const net = useMemo(() => netTexture(), []);
  useEffect(() => () => floor.mat.dispose(), [floor]);
  useEffect(() => () => net.dispose(), [net]);

  const uniformsRef = useRef(floor.uniforms);
  useEffect(() => {
    uniformsRef.current = floor.uniforms;
  }, [floor]);
  useFrame(({ clock }) => {
    const u = uniformsRef.current;
    if (!u) return;
    const b = viewRef.current.ballPos();
    const c = cheerRef.current;
    u.uTime.value = clock.elapsedTime;
    u.uBall.value.set(b.x, b.y);
    u.uGoal.value = Math.max(0, Math.max(c.home, c.away) - 0.35) * 1.2;
    u.uTeam.value.set(teamColors[c.home >= c.away ? 0 : 1]);
  });

  return (
    <group>
      <mesh geometry={ground} material={floor.mat} receiveShadow />
      <Goal side={1} net={net} glow={glass ? preset.neon[1] : undefined} />
      <Goal side={-1} net={net} glow={glass ? preset.neon[0] : undefined} />
    </group>
  );
}
